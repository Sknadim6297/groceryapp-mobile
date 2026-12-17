import { Redirect, router, useIsFocused } from "expo-router";
import { useState } from "react";
import {
    ActivityIndicator,
    Modal,
    Pressable,
    ScrollView,
    StyleSheet,
    Text,
    View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { SideMenu } from "@/components/home/SideMenu";
import { AppIcon, type AppIconName } from "@/components/ui/AppIcon";
import { useToast } from "@/components/ui/AppToast";
import { colors, fonts, homeLayout } from "@/constants/theme";
import { useAuthSession } from "@/context/AuthSessionContext";
import { useCustomerAccount } from "@/context/CustomerAccountContext";
import { useCustomerProfile } from "@/context/CustomerProfileContext";
import { useDeliveryLocation } from "@/context/DeliveryLocationContext";
import { useProfileDraft } from "@/context/ProfileDraftContext";
import { useRememberedCustomer } from "@/context/RememberedCustomerContext";
import { useSavedAddresses } from "@/context/SavedAddressesContext";
import { accountRoutes } from "@/navigation/accountRoutes";
import { profileRoutes } from "@/navigation/profileRoutes";
import { canUseDevelopmentHome, isDevOtpEnabled } from "@/services/devOtp";
import { activeLoginForDisplay, displayCustomer } from "@/services/rememberedCustomer";
import { clearPreviewAccountState } from "@/utils/clearPreviewAccountState";
import { clearSignedInSession } from "@/utils/customerSession";
import {
    registeredDisplayName,
    registeredDisplayPhone,
} from "@/utils/registeredIdentity";

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean).slice(0, 2);
  return parts.map((part) => part.charAt(0).toUpperCase()).join("");
}

export function ProfileScreenView() {
  const focused = useIsFocused();
  const insets = useSafeAreaInsets();
  const { hydrated, session, devSession, clearAuthSession } = useAuthSession();
  const { customer: remembered, clearRememberedCustomer } =
    useRememberedCustomer();
  const { account, clearAccount } = useCustomerAccount();
  const { showToast } = useToast();
  const { clearDraft } = useProfileDraft();
  const { clearDelivery } = useDeliveryLocation();
  const { clearActiveBook } = useSavedAddresses();
  const { profile, clearActiveProfile } = useCustomerProfile();
  const [menuOpen, setMenuOpen] = useState(false);
  const [logoutOpen, setLogoutOpen] = useState(false);

  if (!hydrated) {
    return (
      <View style={[styles.screen, styles.centered]} accessibilityLabel="Loading profile">
        <ActivityIndicator color={colors.primaryInk} />
      </View>
    );
  }

  const developmentHome = canUseDevelopmentHome(devSession);
  if (!session && !developmentHome) {
    if (!focused) {
      return null;
    }
    return <Redirect href={profileRoutes.login} />;
  }

  const identity = displayCustomer(
    activeLoginForDisplay(session, devSession, isDevOtpEnabled()),
    account,
    remembered,
  );
  const effectiveIdentity =
    identity && profile?.name?.trim() && (!profile.mobile || profile.mobile === identity.mobile)
      ? { ...identity, name: profile.name.trim() }
      : identity;
  const mobile = registeredDisplayPhone(effectiveIdentity);
  const mark = initials(registeredDisplayName(effectiveIdentity));

  function goBack() {
    if (router.canGoBack()) {
      router.back();
      return;
    }
    router.navigate("/home");
  }

  async function confirmLogout() {
    setLogoutOpen(false);
    const cleared = await clearSignedInSession({
      clearAuthSession,
      clearAccount,
      clearRememberedCustomer,
      clearDraft,
      clearDelivery,
      clearSavedAddresses: clearActiveBook,
      clearCustomerProfile: clearActiveProfile,
      clearPreviewAccountState: () => {
        void clearPreviewAccountState();
      },
    });
    if (!cleared) showToast("warning", "Signed out, but some sign-in data could not be cleared from this device.");
    router.replace(profileRoutes.login);
  }

  return (
    <View style={styles.screen}>
      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Go back"
          onPress={goBack}
          style={({ pressed }) => [
            styles.iconButton,
            pressed && styles.pressed,
          ]}
        >
          <AppIcon name="back" color={colors.text} size={24} />
        </Pressable>
        <View style={styles.avatar}>
          {mark ? (
            <Text style={styles.avatarText}>{mark}</Text>
          ) : (
            <AppIcon name="profile" color={colors.primaryInk} size={22} />
          )}
        </View>
        <View style={styles.identity}>
          <Text numberOfLines={1} style={styles.name}>
            {registeredDisplayName(effectiveIdentity)}
          </Text>
          <Text numberOfLines={1} style={styles.phone}>
            {mobile}
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Menu"
          accessibilityState={{ expanded: menuOpen }}
          onPress={() => setMenuOpen(true)}
          style={({ pressed }) => [
            styles.iconButton,
            pressed && styles.pressed,
          ]}
        >
          <AppIcon name="menu" color={colors.text} size={24} />
        </Pressable>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.content,
          { paddingBottom: Math.max(insets.bottom, 12) + 96 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={[styles.column, { maxWidth: homeLayout.maxWidth }]}>
          <OptionRow
            icon="pencil"
            title="My Account"
            onPress={() => router.push(profileRoutes.account)}
          />
          <OptionRow
            icon="bag"
            title="My Orders"
            onPress={() => router.push("/orders")}
          />
          <OptionRow
            icon="refresh"
            title="Buy Again"
            onPress={() => router.push("/buy-again")}
          />
          <OptionRow
            icon="stores"
            title="My Addresses"
            onPress={() => router.push(profileRoutes.addresses)}
          />
          <OptionRow
            icon="heart"
            title="Wishlist"
            onPress={() => router.push(profileRoutes.wishlist)}
          />
          <OptionRow
            icon="ticket"
            title="Promocodes & Coupons"
            onPress={() => router.push('/coupons')}
          />
          <OptionRow
            icon="history"
            title="Transactions"
            onPress={() => router.push(accountRoutes.transactions)}
          />
          <OptionRow
            icon="returns"
            title="Returns & Refunds"
            onPress={() => router.push(accountRoutes.returns)}
          />
          <OptionRow
            icon="bell"
            title="Notifications"
            onPress={() => router.push('/notifications')}
          />
          <OptionRow
            icon="chat"
            title="Complaints"
            onPress={() => router.push(accountRoutes.complaints)}
          />
          <OptionRow
            icon="headset"
            title="Help & Support"
            onPress={() => router.push(profileRoutes.help)}
          />
          <OptionRow
            icon="settings"
            title="Settings"
            onPress={() => router.push(accountRoutes.settings)}
          />

          {/* Pushes logout to the visual bottom when the menu is short. */}
          <View style={styles.bottomSpacer} />

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Logout"
            onPress={() => setLogoutOpen(true)}
            style={({ pressed }) => [styles.logout, pressed && styles.pressed]}
          >
            <Text style={styles.logoutLabel}>Logout</Text>
            <AppIcon name="chevron" color={colors.text} size={22} />
          </Pressable>
        </View>
      </ScrollView>

      <SideMenu visible={menuOpen} onClose={() => setMenuOpen(false)} />
      <LogoutSheet
        visible={logoutOpen}
        onClose={() => setLogoutOpen(false)}
        onConfirm={confirmLogout}
      />
    </View>
  );
}

function OptionRow({
  icon,
  title,
  onPress,
}: {
  icon: AppIconName;
  title: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      onPress={onPress}
      style={({ pressed }) => [styles.option, pressed && styles.pressed]}
    >
      <AppIcon name={icon} color={colors.text} size={22} />
      <Text numberOfLines={1} style={styles.optionTitle}>
        {title}
      </Text>
      <AppIcon name="chevron" color={colors.textSecondary} size={18} />
    </Pressable>
  );
}

function LogoutSheet({
  visible,
  onClose,
  onConfirm,
}: {
  visible: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const insets = useSafeAreaInsets();
  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <View style={styles.modalRoot}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close logout options"
          onPress={onClose}
          style={styles.backdrop}
        />
        <View
          style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 16) }]}
        >
          <Text style={styles.sheetTitle}>Log out?</Text>
          <Text style={styles.sheetCopy}>
            This signs out the account saved for this session.
          </Text>
          <View style={styles.sheetActions}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Cancel logout"
              onPress={onClose}
              style={({ pressed }) => [
                styles.sheetButton,
                styles.sheetCancel,
                pressed && styles.pressed,
              ]}
            >
              <Text style={styles.sheetCancelLabel}>Cancel</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Confirm logout"
              onPress={onConfirm}
              style={({ pressed }) => [
                styles.sheetButton,
                styles.sheetConfirm,
                pressed && styles.pressed,
              ]}
            >
              <Text style={styles.sheetConfirmLabel}>Log out</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  centered: {
    alignItems: "center",
    justifyContent: "center",
  },
  screen: {
    flex: 1,
    backgroundColor: colors.warmBackground,
  },
  header: {
    backgroundColor: colors.brightYellow,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 8,
    paddingBottom: 12,
  },
  iconButton: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.white,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: {
    fontFamily: fonts.bold,
    fontSize: 15,
    lineHeight: 18,
    color: colors.primaryInk,
  },
  identity: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  name: {
    fontFamily: fonts.bold,
    fontSize: 16,
    lineHeight: 20,
    color: colors.text,
  },
  phone: {
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 18,
    color: colors.text,
  },
  scroll: {
    flex: 1,
  },
  content: {
    flexGrow: 1,
    alignItems: "center",
  },
  column: {
    width: "100%",
    flexGrow: 1,
    paddingHorizontal: 16,
    paddingTop: 14,
    gap: 10,
  },
  bottomSpacer: {
    flexGrow: 1,
    minHeight: 12,
  },
  option: {
    minHeight: 52,
    borderRadius: 14,
    backgroundColor: colors.white,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  optionTitle: {
    flex: 1,
    minWidth: 0,
    fontFamily: fonts.semibold,
    fontSize: 15,
    lineHeight: 20,
    color: colors.text,
  },
  logout: {
    minHeight: 52,
    marginTop: 4,
    borderRadius: 14,
    backgroundColor: colors.primary,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
  },
  logoutLabel: {
    fontFamily: fonts.bold,
    fontSize: 15,
    lineHeight: 20,
    letterSpacing: 0.4,
    color: colors.text,
  },
  pressed: {
    opacity: 0.78,
  },
  modalRoot: {
    flex: 1,
    justifyContent: "flex-end",
  },
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(23, 23, 23, 0.4)",
  },
  sheet: {
    backgroundColor: colors.white,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingHorizontal: 16,
    paddingTop: 18,
    gap: 10,
  },
  sheetTitle: {
    fontFamily: fonts.bold,
    fontSize: 18,
    lineHeight: 24,
    color: colors.text,
  },
  sheetCopy: {
    fontFamily: fonts.regular,
    fontSize: 14,
    lineHeight: 20,
    color: colors.textSecondary,
  },
  sheetActions: {
    flexDirection: "row",
    gap: 10,
    marginTop: 4,
  },
  sheetButton: {
    flex: 1,
    minHeight: 48,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  sheetCancel: {
    backgroundColor: colors.softBackground,
  },
  sheetConfirm: {
    backgroundColor: colors.primary,
  },
  sheetCancelLabel: {
    fontFamily: fonts.semibold,
    fontSize: 15,
    lineHeight: 20,
    color: colors.text,
  },
  sheetConfirmLabel: {
    fontFamily: fonts.bold,
    fontSize: 15,
    lineHeight: 20,
    color: colors.text,
  },
});
