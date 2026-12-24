import React from "react";
import { Image, ImageProps, ImageStyle, StyleProp } from "react-native";
import { StorageBucket, useSignedUrl } from "@/lib/storage";

type Props = Omit<ImageProps, "source" | "style"> & {
  bucket: StorageBucket;
  /** Opslagpad of (legacy) publieke URL uit de database - null/undefined toont meteen de placeholder. */
  path: string | null | undefined;
  /** Een altijd-geldige URL (bv. `avatarPlaceholder(...)`/`sportPhotoPlaceholder(...)`) - nooit zelf een signed-URL-kandidaat. */
  placeholderUri: string;
  style?: StyleProp<ImageStyle>;
};

/**
 * `<Image>` voor een foto die via `lib/storage.ts`'s `getSignedUrl()`
 * getoond moet worden (profielfoto/avatar in "profile-photos",
 * chatafbeelding in "chat-images") - zie dat bestand voor waarom dit
 * nodig is sinds beide buckets privé zijn
 * (`0047_private_storage.sql`). Toont `placeholderUri` zolang de link nog
 * laadt, mislukt, of er simpelweg geen foto is (`path` is leeg) - nooit
 * een lege/kapotte afbeelding.
 */
export function StorageImage({ bucket, path, placeholderUri, style, ...imageProps }: Props) {
  const { url } = useSignedUrl(bucket, path);
  return <Image source={{ uri: url ?? placeholderUri }} style={style} {...imageProps} />;
}
