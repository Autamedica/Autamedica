import figma from '@figma/code-connect';
import { Skeleton, SkeletonCard, SkeletonDashboard } from '../Skeleton';

const FIGMA_SKELETON_URL = '<FIGMA_SKELETON>';

figma.connect(Skeleton, FIGMA_SKELETON_URL, {
  props: {
    circle: figma.boolean('Circle'),
  },
  example: ({ circle }) => (
    <Skeleton circle={circle} className={circle ? 'h-12 w-12' : 'h-4 w-48'} />
  ),
});

figma.connect(SkeletonCard, FIGMA_SKELETON_URL, {
  variant: { Pattern: 'Card' },
  example: () => <SkeletonCard />,
});

figma.connect(SkeletonDashboard, FIGMA_SKELETON_URL, {
  variant: { Pattern: 'Dashboard' },
  props: {
    locale: figma.enum('Locale', {
      ES: 'es',
      PT: 'pt',
    }),
  },
  example: ({ locale }) => <SkeletonDashboard locale={locale} />,
});
