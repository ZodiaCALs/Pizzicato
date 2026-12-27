import { FolderBrowser } from '@/components/FolderBrowser';
import { HeaderActions } from '@/components/HeaderActions';
import { t } from '@/text';

export default function OwnerFiles() {
  return <FolderBrowser folderId={null} canManage largeTitle={t.tabs.files} tabs headerRight={<HeaderActions />} />;
}
