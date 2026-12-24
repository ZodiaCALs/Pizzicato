import { FolderBrowser } from '@/components/FolderBrowser';
import { HeaderActions } from '@/components/HeaderActions';

export default function OwnerFiles() {
  return <FolderBrowser folderId={null} canManage largeTitle="Files" tabs headerRight={<HeaderActions />} />;
}
