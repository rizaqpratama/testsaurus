'use client';

import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { useAppStore } from '@/store';
import Modal from '@/components/ui/Modal';
import ProjectForm from '@/components/projects/ProjectForm';
import FolderForm from '@/components/folders/FolderForm';
import MoveToFolderModal from '@/components/folders/MoveToFolderModal';
import GenerateFromJiraModal from '@/components/ai/GenerateFromJiraModal';
import SearchDialog from '@/components/search/SearchDialog';
import type { Project, Folder } from '@/types';
import type { MoveItemPayload } from '@/components/folders/MoveToFolderModal';

export default function GlobalModals() {
  const { activeModal, modalPayload, closeModal, refreshProjects, refreshFolders } = useAppStore();
  const router = useRouter();

  const handleProjectSuccess = (_p: Project) => {
    closeModal();
    refreshProjects();
    router.refresh();
  };

  const handleFolderSuccess = (f: Folder) => {
    closeModal();
    refreshFolders();
    toast.success(activeModal === 'edit-folder' ? `"${f.name}" updated` : `"${f.name}" created`);
  };

  return (
    <>
      <SearchDialog />

      <Modal
        open={activeModal === 'create-project' || activeModal === 'edit-project'}
        onClose={closeModal}
        title={activeModal === 'edit-project' ? 'Edit Project' : 'New Project'}
      >
        <ProjectForm
          project={activeModal === 'edit-project' ? (modalPayload as Project) : undefined}
          onSuccess={handleProjectSuccess}
          onCancel={closeModal}
        />
      </Modal>

      <Modal
        open={activeModal === 'create-folder' || activeModal === 'edit-folder'}
        onClose={closeModal}
        title={activeModal === 'edit-folder' ? 'Edit Folder' : 'New Folder'}
      >
        {(activeModal === 'create-folder' || activeModal === 'edit-folder') && (
          <FolderForm
            projectId={(modalPayload as any)?.projectId}
            parentId={(modalPayload as any)?.parentId}
            folder={activeModal === 'edit-folder' ? (modalPayload as any)?.folder : undefined}
            onSuccess={handleFolderSuccess}
            onCancel={closeModal}
          />
        )}
      </Modal>

      <Modal
        open={activeModal === 'move-item'}
        onClose={closeModal}
        title={`Move ${(modalPayload as MoveItemPayload)?.itemType === 'folder' ? 'Folder' : 'Test Case'}`}
      >
        {activeModal === 'move-item' && (
          <MoveToFolderModal
            payload={modalPayload as MoveItemPayload}
            onSuccess={() => { closeModal(); router.refresh(); }}
            onCancel={closeModal}
          />
        )}
      </Modal>

      {activeModal === 'generate-from-jira' && (modalPayload as any)?.projectId && (
        <GenerateFromJiraModal
          open
          onClose={closeModal}
          projectId={(modalPayload as any).projectId}
          initialFolderId={(modalPayload as any).folderId}
        />
      )}
    </>
  );
}
