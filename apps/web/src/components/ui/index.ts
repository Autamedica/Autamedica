// Existing components
export { Badge } from './Badge';
export { Card, CardContent } from './Card';
export { Input } from './Input';
export { EmptyState, type EmptyStateProps } from './EmptyState';
export { ErrorState, type ErrorStateProps } from './ErrorState';
export { LoadingState, type LoadingStateProps } from './LoadingState';
export { Skeleton, SkeletonCard, SkeletonDashboard, type SkeletonProps } from './Skeleton';
export {
  StateFeedback,
  type FeedbackStateKind,
  type StateFeedbackAction,
  type StateFeedbackProps,
} from './StateFeedback';
export { Table, TableHead, TableBody, TableRow, TableHeader, TableCell } from './Table';

// AM component library (typed variants)
export { ButtonAM, type ButtonAMProps } from './ButtonAM';
export { CardAM, type CardAMProps } from './CardAM';
export { BadgeAM, type BadgeAMProps } from './BadgeAM';
export { InputAM, type InputAMProps } from './InputAM';

// Design System interactive workbench & flow prototypes (Phases 2-4)
export {
  DesignSystemWorkbench,
  type DesignSystemWorkbenchProps,
} from './design-system/DesignSystemWorkbench';
export {
  FlowPrototypes,
  type FlowPrototypesProps,
  type PrototypeFlowId,
} from './design-system/FlowPrototypes';

// Senior Motion primitives (WCAG reduced-motion aware)
export {
  MotionProvider,
  MotionStatePanel,
  MotionFeedbackContainer,
  getMotionTransition,
  createStatePanelVariants,
  useEffectiveReducedMotion,
  type MotionPreset,
  type MotionProviderProps,
  type MotionStatePanelProps,
  type MotionFeedbackContainerProps,
} from './motion/MotionPrimitives';
