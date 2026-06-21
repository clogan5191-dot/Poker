import { redirect } from 'next/navigation';
import { getCurrentUser, recordRecentTable } from '../../../lib/auth';
import { TableRoom } from './table-room';

export default async function TablePage({
  params
}: {
  params: Promise<{ tableId: string }>;
}) {
  const currentUser = await getCurrentUser();

  if (!currentUser) {
    redirect('/login');
  }

  const { tableId } = await params;
  recordRecentTable(currentUser.id, tableId);

  return <TableRoom tableId={tableId} userId={currentUser.id} username={currentUser.username} />;
}