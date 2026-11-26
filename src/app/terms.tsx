import { StyleSheet, Text } from 'react-native';

import { AccountScreenShell } from '@/components/account/AccountScreenShell';
import { AccountSectionCard } from '@/components/account/AccountSectionCard';
import { BackendStatusBanner } from '@/components/ui/BackendStatusBanner';
import { BRAND_NAME } from '@/constants/brand';
import { colors, fonts } from '@/constants/theme';
import { accountRoutes } from '@/navigation/accountRoutes';

export default function TermsScreen() {
  return (
    <AccountScreenShell title="Terms & Conditions" fallbackHref={accountRoutes.settings}>
      <BackendStatusBanner
        title="Published Terms URL Pending"
        badgeLabel="Legal Review"
        icon="info"
        message="This summary outlines standard customer usage rules. Final store Terms & Conditions reviewed by legal counsel should be linked before store release."
      />

      <AccountSectionCard title="1. Eligibility & Account Use">
        <Text style={styles.body}>
          By signing in to {BRAND_NAME}, you agree to provide an accurate mobile number and delivery address for grocery order fulfillment and OTP verification.
        </Text>
      </AccountSectionCard>

      <AccountSectionCard title="2. Pricing, Availability & Coupons">
        <Text style={styles.body}>
          Product pricing, stock availability, delivery charges, and applicable taxes are determined by the store server at checkout time. Promotional coupons or wallet credits apply only when supported and validated by the server.
        </Text>
      </AccountSectionCard>

      <AccountSectionCard title="3. Payments & Order Verification">
        <Text style={styles.body}>
          Orders are confirmed only after server-side payment verification or authorized store confirmation. Unsupported actions such as cash on delivery or instant returns remain disabled until backed by verified store APIs.
        </Text>
      </AccountSectionCard>

      <AccountSectionCard title="4. Cancellations, Returns & Support">
        <Text style={styles.body}>
          Eligibility for cancellations, returns, or refunds follows store policies once backend order-modification endpoints are enabled. For assistance, open Help Center in the app.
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
