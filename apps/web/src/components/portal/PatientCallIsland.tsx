'use client';

import { withErrorBoundary } from '@/components/ErrorBoundary';
import PatientCallPage from '@/components/patients/calls/PatientCallPage';

export const PatientCallIsland = withErrorBoundary(PatientCallPage, {
  surface: 'patients/call',
  variant: 'light',
  homeHref: '/patients',
});

export default PatientCallIsland;
