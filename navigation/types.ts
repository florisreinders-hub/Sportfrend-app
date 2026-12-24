export type RootStackParamList = {
  Login: undefined;
  Register: undefined;
  RegisterDetails: undefined;
  EmailConfirmed: undefined;
  ForgotPassword: undefined;
  LocationSetup: undefined;
  Home: { tab?: "ontdekken" | "connecties" } | undefined;
  // matchedPhoto/photo (hieronder): het rauwe opslagpad (of, vóór
  // 0047_private_storage.sql, de volledige publieke URL) uit
  // profiles.photo_url, nooit al vooraf opgelost naar een placeholder -
  // de ontvangende schermen lossen dit zelf op via StorageImage/
  // useSignedUrl (lib/storage.ts), met hun eigen placeholder (meestal
  // avatarPlaceholder(otherUserId/matchedUserId)). Dat houdt de sessie-
  // brede signed-URL-cache (lib/storage.ts) bruikbaar, en een `null` komt
  // hier dus ook echt als `null` aan, niet als een kant-en-klare
  // placeholder-URL die StorageImage dan zou proberen te herleiden.
  Match: { matchId: string; matchedName: string; matchedPhoto: string | null; matchedUserId: string };
  Filter: undefined;
  SporterProfile: { sporterId: string };
  Profile: undefined;
  EditProfile: undefined;
  Menu: undefined;
  ChatList: undefined;
  ChatDetail: { chatId: string; name: string; photo: string | null; otherUserId: string };
  PostsFeed: undefined;
  Notifications: undefined;
  NewPost: { eventDate?: string } | undefined;
  Settings: undefined;
  Pricing: undefined;
  Helpdesk: undefined;
  Faq: undefined;
  Support: undefined;
  ChangeEmail: undefined;
  WithdrawSubscription: undefined;
  WithdrawalModelForm: undefined;
  DataExport: undefined;
  MyTrainings: undefined;
  Moderation: undefined;
  Availability: undefined;
  Onboarding: undefined;
  /** Enige route in de geschorst-stack (RootNavigator.tsx) - zie SuspendedScreen.tsx. */
  Suspended: undefined;
};
