'use client';

import { withErrorBoundary } from '@/components/ErrorBoundary';
import DoctorCallPage from '@/components/doctors/calls/DoctorCallPage';

export const DoctorCallIsland = withErrorBoundary(DoctorCallPage, {
  surface: 'doctors/call',
  variant: 'light',
  homeHref: '/doctors',
});

export default DoctorCallIsland;
