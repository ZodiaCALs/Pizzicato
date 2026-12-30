import { RemindersSection } from '@/components/RemindersSection';
import { setLeads, useLeads } from '@/lib/reminder-choices';
import { t } from '@/text';
import { Screen } from '@/ui';

// How long before every meeting this phone reminds you, unless the meeting has other reminders.
export default function RemindersScreen() {
  return (
    <Screen title={t.reminders.usual}>
      <RemindersSection footer={t.reminders.usualText} value={useLeads()} onChange={(leads) => setLeads(leads)} />
    </Screen>
  );
}
