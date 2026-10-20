'use client';
import {useParams} from 'next/navigation';
import InvestigationOverview from '@/components/test-runs/InvestigationOverview';
export default function InvestigationsPage(){const {projectId}=useParams<{projectId:string}>();return <InvestigationOverview projectId={Number(projectId)}/>;}
