'use client';

import dynamic from 'next/dynamic';

const AiAssistantPanel = dynamic(() => import('./AiAssistantPanel'), { ssr: false });

export default function AiAssistantPanelLoader() {
  return <AiAssistantPanel />;
}
