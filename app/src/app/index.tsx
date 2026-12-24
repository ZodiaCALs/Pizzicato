import { Redirect } from 'expo-router';

import { Loading } from '@/components/ui';
import { useSession } from '@/lib/session';

export default function Index() {
  const { state } = useSession();
  if (state.status === 'signed_in') {
    return <Redirect href={state.profile.role === 'owner' ? '/owner' : '/member'} />;
  }
  if (state.status === 'signed_out') return <Redirect href="/sign-in" />;
  return <Loading />;
}
