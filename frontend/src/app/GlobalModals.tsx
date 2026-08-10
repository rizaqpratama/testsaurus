'use client';

import { useRouter } from 'next/navigation';
import { useAppStore } from '@/store';
import Modal from '@/components/ui/Modal';
import ProjectForm from '@/components/projects/ProjectForm';
import FolderForm from '@/components/folders/FolderForm';
import TestSuiteForm from '@/components/test-suites/TestSuiteForm';
import MoveToFolderModal from '@/components/folders/MoveToFolderModal';
import DuplicateTestCaseModal from '@/components/test-cases/DuplicateTestCaseModal';
import GenerateFromJiraModal from '@/components/ai/GenerateFromJiraModal';
import SearchDialog from '@/components/search/SearchDialog';
import type { Project, Folder, TestSuite } from '@/types';
import type { MoveItemPayload } from '@/components/folders/MoveToFolderModal';
import type { DuplicateTestCasePayload } from '@/components/test-cases/DuplicateTestCaseModal';

export default function GlobalModals() {
  const { activeModal, modalPayload, closeModal, refreshProjects, refreshFolders, refreshTestSuites } = useAppStore();
  const router = useRouter();

  const handleProjectSuccess = (_p: Project) => {
    closeModal();
    refreshProjects();
    router.refresh();
  };

  const handleFolderSuccess = (_f: Folder) => {
    closeModal();
    refreshFolders();
    router.refresh();
  };

  const handleTestSuiteSuccess = (_s: TestSuite) => {
    closeModal();
    refreshTestSuites();
    router.refresh();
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
            testSuiteId={(modalPayload as any)?.testSuiteId}
            folder={activeModal === 'edit-folder' ? (modalPayload as any)?.folder : undefined}
            onSuccess={handleFolderSuccess}
            onCancel={closeModal}
          />
        )}
      </Modal>

      <Modal
        open={activeModal === 'create-test-suite' || activeModal === 'edit-test-suite'}
        onClose={closeModal}
        title={activeModal === 'edit-test-suite' ? 'Edit Test Suite' : 'New Test Suite'}
      >
        {(activeModal === 'create-test-suite' || activeModal === 'edit-test-suite') && (
          <TestSuiteForm
            projectId={(modalPayload as any)?.projectId}
            suite={activeModal === 'edit-test-suite' ? (modalPayload as any)?.suite : undefined}
            onSuccess={handleTestSuiteSuccess}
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

      <Modal
        open={activeModal === 'duplicate-test-case'}
        onClose={closeModal}
        title="Duplicate Test Case"
        className="sm:max-w-xl"
      >
        {activeModal === 'duplicate-test-case' && (
          <DuplicateTestCaseModal
            payload={modalPayload as DuplicateTestCasePayload}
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
