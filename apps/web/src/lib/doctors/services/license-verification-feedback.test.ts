import { describe, expect, it } from 'vitest';
import {
  getLicenseVerificationStatusBadge,
  resolveLicenseVerificationFeedback,
} from './license-verification-feedback';

describe('license-verification-feedback', () => {
  it('distinguishes manual review confirmation, mismatch, timeout, unavailable service, and internal errors', () => {
    const pendingReview = resolveLicenseVerificationFeedback('LICENSE_PENDING_REVIEW', 'corr-12345678');
    expect(pendingReview.manualReviewConfirmed).toBe(true);
    expect(pendingReview.shouldRefreshDoctor).toBe(true);
    expect(pendingReview.message).toContain('confirmada para revisión manual');
    expect(pendingReview.message).toContain('Ref: corr-123');

    const mismatch = resolveLicenseVerificationFeedback('LICENSE_DATA_MISMATCH', 'corr-99999999');
    expect(mismatch.manualReviewConfirmed).toBe(true);
    expect(mismatch.tone).toBe('warning');
    expect(mismatch.message).toContain('no coincide');

    const timeout = resolveLicenseVerificationFeedback('SSS_TIMEOUT', 'corr-timeout1');
    expect(timeout.manualReviewConfirmed).toBe(false);
    expect(timeout.retryable).toBe(true);

    const unavailable = resolveLicenseVerificationFeedback('SSS_UNAVAILABLE', 'corr-unavail');
    expect(unavailable.manualReviewConfirmed).toBe(false);
    expect(unavailable.retryable).toBe(true);

    const internal = resolveLicenseVerificationFeedback('INTERNAL_ERROR', 'corr-err1234');
    expect(internal.tone).toBe('error');
    expect(internal.message).toContain('error interno');
  });

  it('returns clear UI badges for every sss_validation_status state', () => {
    expect(getLicenseVerificationStatusBadge('valid').label).toBe('Matrícula verificada');
    expect(getLicenseVerificationStatusBadge('pending_review').label).toBe('Pendiente de revisión manual');
    expect(getLicenseVerificationStatusBadge('rejected').label).toBe('Validación rechazada');
    expect(getLicenseVerificationStatusBadge('pending').label).toBe('Pendiente de verificación automática');
  });
});
