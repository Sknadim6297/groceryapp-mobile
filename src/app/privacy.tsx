import { StyleSheet, Text } from 'react-native';

import { AccountScreenShell } from '@/components/account/AccountScreenShell';
import { AccountSectionCard } from '@/components/account/AccountSectionCard';
import { BackendStatusBanner } from '@/components/ui/BackendStatusBanner';
import { BRAND_NAME } from '@/constants/brand';
import { colors, fonts } from '@/constants/theme';
import { accountRoutes } from '@/navigation/accountRoutes';

export default function PrivacyScreen() {
  return (
    <AccountScreenShell title="Privacy Policy" fallbackHref={accountRoutes.settings}>
      <BackendStatusBanner
        title="Published Privacy Policy URL Pending"
        badgeLabel="Legal Review"
        icon="shield"
        message="This summary outlines the customer app's current data flows. An official counsel-reviewed public Privacy Policy URL must be published before store release."
      />

      <AccountSectionCard title="1. Account & Contact Details">
        <Text style={styles.body}>
          {BRAND_NAME} uses your mobile number, name, and email address (when provided) to authenticate your session via OTP and associate orders and delivery addresses with your customer account on the store backend.
        </Text>
      </AccountSectionCard>

      <AccountSectionCard title="2. Delivery Addresses & Location">
        <Text style={styles.body}>
          Saved delivery addresses are transmitted to the store address API so orders can be fulfilled. Device GPS location, if granted, is only used to help fill your delivery address and is never sold to third parties.
        </Text>
      </AccountSectionCard>

      <AccountSectionCard title="3. Payments & Financial Data">
        <Text style={styles.body}>
          Online payments are delegated to Cashfree Checkout once enabled. This app never collects, processes, or stores raw credit/debit card numbers, CVV codes, UPI PINs, or banking passwords.
        </Text>
      </AccountSectionCard>

      <AccountSectionCard title="4. On-Device Storage & Account Deletion">
        <Text style={styles.body}>
          Session credentials and app preferences are stored locally using secure platform storage (`expo-secure-store`). Automated account deletion requires a dedicated server-side deletion endpoint; until published, please contact store support to request account data removal.
        </Text>
      </AccountSectionCard>
    </AccountScreenShell>
  );
}

const styles = StyleSheet.create({
  body: {
    fontFamily: fonts.regular,
    fontSize: 14,
    lineHeight: 20,
    color: colors.textSecondary,
  },
});
