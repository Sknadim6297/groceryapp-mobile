import { router, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { View } from 'react-native';

/**
 * Legacy `/payment` route — checkout is unified on `/checkout`.
 * Use replace (not Redirect) so `/payment` is not left on the stack for GO_BACK.
 */
export default function PaymentRedirect() {
  const params = useLocalSearchParams<{
    method?: string | string[];
    instructions?: string | string[];
  }>();

  useEffect(() => {
    const method = Array.isArray(params.method) ? params.method[0] : params.method;
    const instructions = Array.isArray(params.instructions)
      ? params.instructions[0]
      : params.instructions;
    router.replace({
      pathname: '/checkout',
      params: {
        ...(method ? { method } : {}),
        ...(instructions ? { instructions } : {}),
      },
    });
  }, [params.instructions, params.method]);

  return <View />;
}
