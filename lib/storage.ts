import { useEffect, useRef, useState } from "react";
import { supabase } from "./supabase";

/**
 * Privacyverklaring v4: "profile-photos", "chat-images" en "post-images"
 * zijn private Storage-buckets (supabase/migrations/0047_private_storage.sql,
 * 0050_post_images_storage.sql) - elke foto wordt getoond via een
 * tijdelijke ondertekende link (`createSignedUrl`/`createSignedUrls`),
 * nooit via `getPublicUrl()`. `profiles.photo_url`/`avatar_url`,
 * `messages.image_url` en `posts.image_url` slaan het kale opslagpad op
 * (bv. "<user_id>/<bestand>"), niet een volledige URL - deze module is de
 * enige plek die weet hoe dat pad in een daadwerkelijk te tonen link wordt
 * omgezet.
 *
 * `posts.image_url` kan, voor een post van vóór 0050_post_images_storage.sql,
 * nog een lokale bestands-URI van het apparaat van de auteur bevatten
 * (NewPostScreen.tsx uploadde de gekozen foto tot die migratie nooit
 * daadwerkelijk naar Storage). Zo'n waarde is géén geldig opslagpad, maar
 * ziet er voor `extractStoragePath` hieronder (die alleen `http(s)`-waarden
 * apart behandelt) wel uit als een kaal pad - `PostCard.tsx` herkent en
 * negeert zo'n waarde daarom zelf al vóórdat die hier (via `StorageImage`)
 * terechtkomt, zodat deze module nooit een signed-URL-aanvraag voor een
 * niet-bestaand object hoeft te doen.
 */
export type StorageBucket = "profile-photos" | "chat-images" | "post-images";

/** Hoe lang een gewone, in de UI getoonde link geldig is. */
export const DEFAULT_EXPIRES_IN_SECONDS = 60 * 60; // 1 uur

/**
 * Hoe lang vóór het echte verlopen een gecachete link als "op" beschouwd
 * wordt en dus alvast vernieuwd wordt - voorkomt dat een component een
 * link laat zien die een paar seconden later alsnog verloopt terwijl hij
 * nog in beeld staat.
 */
const REFRESH_MARGIN_SECONDS = 5 * 60; // 5 minuten

/**
 * Legacy-vorm (vóór 0047): de volledige publieke URL die `getPublicUrl()`
 * teruggaf, bv.
 * "https://<project>.supabase.co/storage/v1/object/public/profile-photos/<user_id>/foo.jpg".
 * Matcht ongeacht host, zodat dit niet van de projectspecifieke Supabase-URL
 * hoeft af te weten.
 */
function publicUrlMarker(bucket: StorageBucket): string {
  return `/storage/v1/object/public/${bucket}/`;
}

/**
 * Herleidt een opgeslagen waarde (kaal pad ná 0047, of de volledige
 * publieke URL van vóór 0047) tot het kale opslagpad dat
 * `createSignedUrl(s)` verwacht. Geeft `null` terug voor een lege waarde
 * of een `http(s)`-waarde die niet op deze bucket's publieke-URL-vorm
 * lijkt (bv. een externe placeholder-URL, of - voor `posts.image_url`,
 * dat hier toch nooit doorheen hoort te gaan - een lokale bestands-URI)
 * zodat de aanroeper die zonder meer als "niet herleidbaar" kan behandelen
 * in plaats van per ongeluk een signed-URL-aanvraag voor iets anders te
 * doen.
 */
export function extractStoragePath(bucket: StorageBucket, value: string | null | undefined): string | null {
  if (!value) return null;
  if (!value.startsWith("http")) return value;

  const marker = publicUrlMarker(bucket);
  const markerIndex = value.indexOf(marker);
  if (markerIndex === -1) return null;

  const tail = value.slice(markerIndex + marker.length).split("?")[0];
  if (!tail) return null;
  try {
    return decodeURIComponent(tail);
  } catch {
    return tail;
  }
}

type CacheEntry = { url: string; expiresAt: number };
/** Key: "<bucket>:<pad>". Module-niveau, dus gedeeld door de hele sessie - zie het hook/component-commentaar verderop voor waarom dat ertoe doet. */
const signedUrlCache = new Map<string, CacheEntry>();

function cacheKey(bucket: StorageBucket, path: string): string {
  return `${bucket}:${path}`;
}

function isFresh(entry: CacheEntry | undefined): entry is CacheEntry {
  return entry != null && entry.expiresAt - REFRESH_MARGIN_SECONDS * 1000 > Date.now();
}

/**
 * Haalt (gebatcht, via `createSignedUrls`) een geldige ondertekende link op
 * voor elke waarde in `values` - nooit één aanvraag per foto. Een waarde
 * die al een frisse link in de cache heeft, wordt niet opnieuw opgevraagd;
 * `null`/niet-herleidbare waarden (zie `extractStoragePath`) en mislukte
 * aanvragen geven `null` terug op precies die positie, de rest van de
 * batch gaat gewoon door. Resultaat staat in dezelfde volgorde als
 * `values`.
 */
export async function getSignedUrls(
  bucket: StorageBucket,
  values: Array<string | null | undefined>,
  expiresInSeconds: number = DEFAULT_EXPIRES_IN_SECONDS
): Promise<Array<string | null>> {
  const paths = values.map((v) => extractStoragePath(bucket, v));
  const results: Array<string | null> = new Array(paths.length).fill(null);

  const toFetch = new Set<string>();
  paths.forEach((path) => {
    if (!path) return;
    const cached = signedUrlCache.get(cacheKey(bucket, path));
    if (!isFresh(cached)) toFetch.add(path);
  });

  if (toFetch.size > 0) {
    const { data, error } = await supabase.storage.from(bucket).createSignedUrls(Array.from(toFetch), expiresInSeconds);
    if (!error && data) {
      const expiresAt = Date.now() + expiresInSeconds * 1000;
      data.forEach((row) => {
        if (row.path && row.signedUrl && !row.error) {
          signedUrlCache.set(cacheKey(bucket, row.path), { url: row.signedUrl, expiresAt });
        }
      });
    }
  }

  paths.forEach((path, i) => {
    if (!path) return;
    const cached = signedUrlCache.get(cacheKey(bucket, path));
    results[i] = cached?.url ?? null;
  });

  return results;
}

/** Enkelvoudige variant van `getSignedUrls()` - zie die functie voor caching/foutgedrag. Gebruik `getSignedUrls()` voor een lijst (bv. een hele Ontdekken-stapel of gespreksoverzicht), nooit deze functie in een lus. */
export async function getSignedUrl(
  bucket: StorageBucket,
  value: string | null | undefined,
  expiresInSeconds: number = DEFAULT_EXPIRES_IN_SECONDS
): Promise<string | null> {
  const [url] = await getSignedUrls(bucket, [value], expiresInSeconds);
  return url;
}

/**
 * React-hook rond `getSignedUrl()` - voor gebruik in losse schermen/
 * componenten (zie `StorageImage` hieronder voor de kant-en-klare
 * `<Image>`-variant). Plant zelf een vernieuwing kort vóór het verlopen
 * (`REFRESH_MARGIN_SECONDS`) zolang de aanroepende component gemonteerd
 * blijft, zodat een scherm dat langer dan de geldigheidsduur open staat
 * (bv. een chat) geen plotseling kapotte link toont.
 *
 * Geeft bewust de LAATST BEKENDE link terug tijdens een vernieuwing (niet
 * even `null`) - dat is wat "dezelfde link blijft binnen een sessie
 * stabiel, dus de afbeeldingscache van Image blijft werken" concreet
 * betekent: zonder dit zou elke vernieuwing de `<Image>` eventjes laten
 * terugvallen op de placeholder en de native afbeeldingscache missen.
 */
export function useSignedUrl(
  bucket: StorageBucket,
  value: string | null | undefined,
  expiresInSeconds: number = DEFAULT_EXPIRES_IN_SECONDS
): { url: string | null; loading: boolean; error: boolean } {
  const [url, setUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(Boolean(value));
  const [error, setError] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (timerRef.current) clearTimeout(timerRef.current);

    const path = extractStoragePath(bucket, value);
    if (!path) {
      setUrl(null);
      setLoading(false);
      setError(false);
      return;
    }

    const run = () => {
      getSignedUrl(bucket, value, expiresInSeconds)
        .then((resolved) => {
          if (cancelled) return;
          setLoading(false);
          if (resolved) {
            setError(false);
            setUrl(resolved);
            const refreshInMs = Math.max((expiresInSeconds - REFRESH_MARGIN_SECONDS) * 1000, 30_000);
            timerRef.current = setTimeout(run, refreshInMs);
          } else {
            setError(true);
          }
        })
        .catch(() => {
          if (!cancelled) {
            setLoading(false);
            setError(true);
          }
        });
    };

    setLoading(true);
    setError(false);
    run();

    return () => {
      cancelled = true;
      if (timerRef.current) clearTimeout(timerRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bucket, value, expiresInSeconds]);

  return { url, loading, error };
}
