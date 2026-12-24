import React from "react";
import { ActivityIndicator, View } from "react-native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { RootStackParamList } from "./types";
import { useAuth } from "@/lib/AuthContext";
import { colors } from "@/constants/theme";

import LoginScreen from "@/app/auth/LoginScreen";
import RegisterScreen from "@/app/auth/RegisterScreen";
import RegisterDetailsScreen from "@/app/auth/RegisterDetailsScreen";
import ForgotPasswordScreen from "@/app/auth/ForgotPasswordScreen";
import LocationSetupScreen from "@/app/auth/LocationSetupScreen";
import EmailConfirmedScreen from "@/app/auth/EmailConfirmedScreen";

import HomeScreen from "@/app/home/HomeScreen";
import MatchScreen from "@/app/home/MatchScreen";
import FilterScreen from "@/app/home/FilterScreen";
import SporterProfileScreen from "@/app/home/SporterProfileScreen";

import ProfileScreen from "@/app/profile/ProfileScreen";
import EditProfileScreen from "@/app/profile/EditProfileScreen";

import ChatListScreen from "@/app/chat/ChatListScreen";
import ChatDetailScreen from "@/app/chat/ChatDetailScreen";
import PostsFeedScreen from "@/app/chat/PostsFeedScreen";
import NotificationsScreen from "@/app/chat/NotificationsScreen";
import NewPostScreen from "@/app/chat/NewPostScreen";

import MenuScreen from "@/app/settings/MenuScreen";
import SettingsScreen from "@/app/settings/SettingsScreen";
import HelpdeskScreen from "@/app/settings/HelpdeskScreen";
import FaqScreen from "@/app/settings/FaqScreen";
import SupportScreen from "@/app/settings/SupportScreen";
import ChangeEmailScreen from "@/app/settings/ChangeEmailScreen";
import WithdrawSubscriptionScreen from "@/app/settings/WithdrawSubscriptionScreen";
import WithdrawalModelFormScreen from "@/app/settings/WithdrawalModelFormScreen";
import DataExportScreen from "@/app/settings/DataExportScreen";
import MyTrainingsScreen from "@/app/settings/MyTrainingsScreen";
import ModerationScreen from "@/app/settings/ModerationScreen";
import AvailabilityScreen from "@/app/settings/AvailabilityScreen";

import PricingScreen from "@/app/premium/PricingScreen";

import OnboardingScreen from "@/app/onboarding/OnboardingScreen";

import SuspendedScreen from "@/app/settings/SuspendedScreen";

const Stack = createNativeStackNavigator<RootStackParamList>();

export function RootNavigator() {
  const { session, initializing, hasLocation, onboardingSeen, checkingLocation, moderationStatus } = useAuth();

  // While signed in, hold the spinner a beat longer to know whether the
  // profile already has a location before the navigator picks its first
  // screen - otherwise it would always land on LocationSetup first (it's
  // simply the first screen registered below) and only redirect afterwards,
  // showing the location screen on every app open even when it's already
  // set.
  if (initializing || (session && checkingLocation)) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.background }}>
        <ActivityIndicator color={colors.primary} size="large" />
      </View>
    );
  }

  // Een geschorste gebruiker ziet UITSLUITEND SuspendedScreen - geen
  // enkele andere route in deze stack is bereikbaar (geen BottomNav,
  // geen diepe link, geen vorige navigatiestatus die terugkeert) zolang
  // moderationStatus.actie === 'schorsing' is. Dit is zelf GEEN
  // beveiligingsgrens (die zit in de database, zie
  // 0049_moderation_enforcement.sql) - puur UX, zodat de gebruiker nooit
  // per ongeluk een scherm ziet dat toch alleen een MD001-foutmelding zou
  // opleveren.
  if (session && moderationStatus?.actie === "schorsing") {
    return (
      <Stack.Navigator screenOptions={{ headerShown: false }}>
        <Stack.Screen name="Suspended" component={SuspendedScreen} />
      </Stack.Navigator>
    );
  }

  // A user with a location already set but who hasn't seen the onboarding
  // carousel yet (existing accounts, the first time this app version
  // reaches their device) lands on Onboarding instead of Home - same
  // one-time treatment as a brand new user, who instead reaches it via
  // LocationSetupScreen's own continueToApp() once they finish that
  // screen (not via this initialRouteName, which only applies on a cold
  // app start).
  const initialRouteName = session ? (hasLocation ? (onboardingSeen ? "Home" : "Onboarding") : "LocationSetup") : "Login";

  return (
    <Stack.Navigator initialRouteName={initialRouteName} screenOptions={{ headerShown: false }}>
      {!session ? (
        <>
          <Stack.Screen name="Login" component={LoginScreen} />
          <Stack.Screen name="Register" component={RegisterScreen} />
          <Stack.Screen name="RegisterDetails" component={RegisterDetailsScreen} />
          <Stack.Screen name="ForgotPassword" component={ForgotPasswordScreen} />
          {/*
            LocationSetup is NOT registered here - it's only ever reached
            while signed in (SettingsScreen's own "Zoekgebied"-row, or this
            navigator's initialRouteName once hasLocation is false after
            RegisterDetailsScreen's signUp()). It used to be duplicated in
            both branches - harmless on its own, but it's also the one
            route name both screen lists had in common, and that's exactly
            what let React Navigation's state reconciliation resolve back
            to it on sign-out instead of resetting to initialRouteName
            ("Login"): a Stack.Navigator whose *children* change (this
            ternary) doesn't remount, so its navigation state carries over,
            and the one surviving route name from before becomes the
            fallback. Removing the duplicate here means no route from the
            signed-in stack survives the sign-out swap, so there's nothing
            left to fall back to but Login.
          */}
          <Stack.Screen name="EmailConfirmed" component={EmailConfirmedScreen} />
        </>
      ) : (
        <>
          <Stack.Screen name="LocationSetup" component={LocationSetupScreen} />
          <Stack.Screen name="EmailConfirmed" component={EmailConfirmedScreen} />
          <Stack.Screen name="Home" component={HomeScreen} />
          <Stack.Screen name="Match" component={MatchScreen} />
          <Stack.Screen name="Filter" component={FilterScreen} />
          <Stack.Screen name="SporterProfile" component={SporterProfileScreen} />
          <Stack.Screen name="Profile" component={ProfileScreen} />
          <Stack.Screen name="EditProfile" component={EditProfileScreen} />
          <Stack.Screen name="Menu" component={MenuScreen} />
          <Stack.Screen name="ChatList" component={ChatListScreen} />
          <Stack.Screen name="ChatDetail" component={ChatDetailScreen} />
          <Stack.Screen name="PostsFeed" component={PostsFeedScreen} />
          <Stack.Screen name="Notifications" component={NotificationsScreen} />
          <Stack.Screen name="NewPost" component={NewPostScreen} />
          <Stack.Screen name="Settings" component={SettingsScreen} />
          <Stack.Screen name="Helpdesk" component={HelpdeskScreen} />
          <Stack.Screen name="Faq" component={FaqScreen} />
          <Stack.Screen name="Support" component={SupportScreen} />
          <Stack.Screen name="ChangeEmail" component={ChangeEmailScreen} />
          <Stack.Screen name="WithdrawSubscription" component={WithdrawSubscriptionScreen} />
          <Stack.Screen name="WithdrawalModelForm" component={WithdrawalModelFormScreen} />
          <Stack.Screen name="DataExport" component={DataExportScreen} />
          <Stack.Screen name="MyTrainings" component={MyTrainingsScreen} />
          <Stack.Screen name="Moderation" component={ModerationScreen} />
          <Stack.Screen name="Availability" component={AvailabilityScreen} />
          <Stack.Screen name="Onboarding" component={OnboardingScreen} />
          <Stack.Screen name="Pricing" component={PricingScreen} />
        </>
      )}
    </Stack.Navigator>
  );
}
