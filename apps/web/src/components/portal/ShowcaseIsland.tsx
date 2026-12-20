'use client';

import { withErrorBoundary } from '@/components/ErrorBoundary';
import { NeuroTriageShowcase } from '@/components/doctors/medical/NeuroTriageShowcase';

export const ShowcaseIsland = withErrorBoundary(NeuroTriageShowcase, {
  surface: 'showcase',
  variant: 'light',
  homeHref: '/',
});

export default ShowcaseIsland;
