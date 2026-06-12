import { AlertTriangle, ArrowDown, ArrowUp, Minus } from 'lucide-react';

export const PRIORITY_OPTIONS = [
  { value: 'low', label: 'Low', icon: ArrowDown },
  { value: 'medium', label: 'Medium', icon: Minus },
  { value: 'high', label: 'High', icon: ArrowUp },
  { value: 'critical', label: 'Critical', icon: AlertTriangle },
] as const;
