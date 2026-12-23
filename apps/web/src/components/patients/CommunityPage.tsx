'use client';

import { patientCatalogText, patientSpecialty } from '@/i18n/patient-catalog';
import { usePatientCommunityPage } from '@/hooks/patients/usePatientCommunityPage';
import { usePortalPrivacy } from '@/hooks/patients/usePortalPrivacy';
import { PermissionError, PortalPermission } from '@/components/patients/PortalPermission';
import { communityBrowserService } from '@/lib/patients/services/community.browser';
import type {
  CommunityComment,
  CommunityGroup,
  CommunityPost,
  CommunitySafetyReason,
  CommunitySafetyRecord,
} from '@/lib/patients/types/community';
import {
  ArrowLeft,
  BadgeCheck,
  Ban,
  Eye,
  Flag,
  Heart,
  Loader2,
  MessageCircle,
  Plus,
  Send,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { getClientI18n, resolveClientLocale, type Locale } from '@/i18n/index';

type CommunityCopy = ReturnType<typeof getClientI18n>['dict']['patientPortal']['community'];

const SAFETY_REASONS: readonly CommunitySafetyReason[] = [
  'privacy',
  'sales',
  'diagnosis',
  'harassment',
  'other',
];

function reasonLabel(reason: CommunitySafetyReason, isPt: boolean): string {
  switch (reason) {
    case 'privacy':
      return isPt ? 'Exposição de dados de saúde de terceiros' : 'Exposición de datos de salud de terceros';
    case 'sales':
      return isPt ? 'Venda ou oferta de medicamentos' : 'Venta u oferta de medicamentos';
    case 'diagnosis':
      return isPt ? 'Diagnóstico definitivo por leigo' : 'Diagnóstico definitivo por persona no médica';
    case 'harassment':
      return isPt ? 'Assédio ou linguagem ofensiva' : 'Acoso o lenguaje ofensivo';
    default:
      return isPt ? 'Outro motivo de moderação' : 'Otro motivo de moderación';
  }
}

function timeAgo(dateStr: string, copy: CommunityCopy): string {
  const diff = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return copy.justNow;
  if (mins < 60) return `${mins}m`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d`;
  return `${Math.floor(days / 7)}${copy.weekSuffix}`;
}

/* ─── Moderation Report Dialog ─── */

function ReportModal({
  target,
  locale,
  onClose,
  onSubmitted,
}: {
  target: { postId: string; commentId?: string };
  locale: Locale;
  onClose: () => void;
  onSubmitted: (record: CommunitySafetyRecord) => void;
}) {
  const isPt = locale === 'pt';
  const [reason, setReason] = useState<CommunitySafetyReason>('privacy');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit() {
    setSubmitting(true);
    setError(null);
    try {
      const record = await communityBrowserService.reportContent({
        postId: target.postId,
        commentId: target.commentId,
        reason,
      });
      onSubmitted(record);
    } catch {
      setError(
        isPt
          ? 'Não foi possível enviar a denúncia. Tente novamente.'
          : 'No se pudo enviar la denuncia. Intentá nuevamente.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 backdrop-blur-sm sm:items-center sm:p-4">
      <div className="absolute inset-0" onClick={onClose} />
      <div className="relative w-full max-w-md rounded-t-2xl border border-sky-200 bg-white p-6 shadow-xl sm:rounded-2xl">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-base font-bold text-neutral-900">
            {isPt ? 'Denunciar conteúdo à moderação' : 'Denunciar contenido a moderación'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={isPt ? 'Fechar' : 'Cerrar'}
            className="rounded-full p-1.5 text-neutral-500 hover:bg-sky-50 hover:text-neutral-900"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mb-4 text-xs leading-5 text-neutral-600">
          {isPt
            ? 'Denúncias de exposição de dados de saúde têm revisão prioritária (até 4h). Demais casos são analisados em até 24h.'
            : 'Las denuncias por exposición de datos de salud tienen revisión prioritaria (hasta 4h). El resto se revisa en hasta 24h.'}
        </p>

        <div className="space-y-2">
          {SAFETY_REASONS.map((item) => (
            <label
              key={item}
              className={`flex cursor-pointer items-center gap-3 rounded-xl border p-3 text-sm transition ${
                reason === item
                  ? 'border-[#0EA5E9] bg-sky-50 text-neutral-900'
                  : 'border-sky-100 bg-white text-neutral-700 hover:border-sky-200'
              }`}
            >
              <input
                type="radio"
                name="safety-reason"
                value={item}
                checked={reason === item}
                onChange={() => setReason(item)}
                className="accent-[#0EA5E9]"
              />
              <span>{reasonLabel(item, isPt)}</span>
            </label>
          ))}
        </div>

        {error && (
          <p role="alert" className="mt-3 text-xs font-medium text-red-700">
            {error}
          </p>
        )}

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-full border border-sky-200 bg-white px-4 py-2 text-xs font-semibold text-neutral-700 hover:bg-sky-50"
          >
            {isPt ? 'Cancelar' : 'Cancelar'}
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={() => void handleSubmit()}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#0EA5E9] px-5 py-2 text-xs font-semibold text-[#050505] hover:bg-[#38BDF8] disabled:opacity-50"
          >
            {submitting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Flag className="h-3.5 w-3.5" />}
            {isPt ? 'Enviar denúncia' : 'Enviar denuncia'}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ─── Post Card (Feed) ─── */

function PostCard({
  post,
  isOwnPost,
  locale,
  onReact,
  onOpen,
  onReport,
  onBlock,
  copy,
}: {
  post: CommunityPost;
  isOwnPost: boolean;
  locale: Locale;
  copy: CommunityCopy;
  onReact: (postId: string) => Promise<void>;
  onOpen: (post: CommunityPost) => void;
  onReport: (postId: string) => void;
  onBlock: (postId: string) => Promise<void>;
}) {
  const isPt = locale === 'pt';
  const [reacting, setReacting] = useState(false);
  const [blocking, setBlocking] = useState(false);

  async function handleReact(e: React.MouseEvent) {
    e.stopPropagation();
    setReacting(true);
    try { await onReact(post.id); } finally { setReacting(false); }
  }

  async function handleBlock(e: React.MouseEvent) {
    e.stopPropagation();
    setBlocking(true);
    try { await onBlock(post.id); } finally { setBlocking(false); }
  }

  const isUpdated = post.updated_at && post.updated_at !== post.created_at;

  return (
    <article
      onClick={() => onOpen(post)}
      className="cursor-pointer overflow-hidden rounded-2xl border border-sky-100 bg-white shadow-sm transition-all hover:border-sky-300 hover:shadow-md active:scale-[0.99]"
    >
      <div className="p-5">
        <div className="flex items-start gap-3">
          <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-bold ${
            post.is_anonymous ? 'bg-neutral-100 text-neutral-500' : 'bg-sky-50 text-[#0284C7]'
          }`}>
            {post.is_anonymous ? '?' : (post.author_display_name ?? 'P').charAt(0).toUpperCase()}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className={`truncate text-sm ${post.is_anonymous ? 'font-medium italic text-neutral-500' : 'font-semibold text-neutral-900'}`}>
                {post.is_anonymous ? copy.anonymous : post.author_display_name ?? copy.patient}
              </span>
              <span className="text-xs text-neutral-400">
                {isUpdated ? `${copy.updated} ${timeAgo(post.updated_at, copy)}` : timeAgo(post.created_at, copy)}
              </span>
            </div>

            {post.title && (
              <h3 className="mt-2 text-[15px] font-bold text-neutral-900">{post.title}</h3>
            )}

            <p className="mt-1.5 text-sm leading-relaxed text-neutral-600">
              {post.content.length > 280 ? `${post.content.slice(0, 280)}...` : post.content}
            </p>

            {post.tags.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {post.tags.map((tag) => (
                  <span key={tag} className="rounded-full bg-sky-50 px-2.5 py-0.5 text-[11px] font-semibold text-[#0284C7]">
                    #{tag}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Actions bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-sky-100 px-5 py-2.5 text-xs text-neutral-500">
        <div className="flex items-center gap-5">
          <button
            type="button"
            onClick={handleReact}
            disabled={reacting}
            className="inline-flex items-center gap-1.5 font-semibold transition-colors hover:text-[#0EA5E9] disabled:opacity-50"
          >
            {reacting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Heart className="h-3.5 w-3.5" />}
            {post.reaction_count}
          </button>
          <span className="inline-flex items-center gap-1.5 font-medium">
            <MessageCircle className="h-3.5 w-3.5" /> {post.comment_count}
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium">
            <Eye className="h-3.5 w-3.5" /> {post.view_count}
          </span>
        </div>

        {!isOwnPost && (
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); onReport(post.id); }}
              className="inline-flex items-center gap-1 font-medium text-neutral-500 hover:text-neutral-900"
            >
              <Flag className="h-3.5 w-3.5" />
              {isPt ? 'Denunciar' : 'Denunciar'}
            </button>
            <button
              type="button"
              disabled={blocking}
              onClick={handleBlock}
              className="inline-flex items-center gap-1 font-medium text-neutral-500 hover:text-red-700 disabled:opacity-50"
            >
              <Ban className="h-3.5 w-3.5" />
              {isPt ? 'Bloquear' : 'Bloquear'}
            </button>
          </div>
        )}
      </div>
    </article>
  );
}

/* ─── Post Detail View ─── */

function PostDetailView({
  post,
  viewerPatientId,
  locale,
  privacy,
  onBack,
  onReact,
  onReport,
  onBlock,
  copy,
}: {
  post: CommunityPost;
  viewerPatientId: string | null;
  locale: Locale;
  privacy: ReturnType<typeof usePortalPrivacy>;
  copy: CommunityCopy;
  onBack: () => void;
  onReact: (postId: string) => Promise<void>;
  onReport: (target: { postId: string; commentId?: string }) => void;
  onBlock: (target: { postId: string; commentId?: string }) => Promise<void>;
}) {
  const isPt = locale === 'pt';
  const canParticipate = privacy.allowed('community');
  const canShowIdentity = privacy.allowed('identity');

  const [comments, setComments] = useState<CommunityComment[]>([]);
  const [loadingComments, setLoadingComments] = useState(true);
  const [commentText, setCommentText] = useState('');
  const [isAnonymous, setIsAnonymous] = useState(!canShowIdentity);
  const [submitting, setSubmitting] = useState(false);
  const [commentError, setCommentError] = useState<string | null>(null);
  const [reacting, setReacting] = useState(false);

  useEffect(() => {
    if (!canShowIdentity) {
      setIsAnonymous(true);
    }
  }, [canShowIdentity]);

  const fetchComments = useCallback(async () => {
    setLoadingComments(true);
    try {
      const data = await communityBrowserService.getComments(post.id);
      setComments(data);
    } catch {
      // silent fail — comments just won't show
    } finally {
      setLoadingComments(false);
    }
  }, [post.id]);

  useEffect(() => { void fetchComments(); }, [fetchComments]);

  async function handleSubmitComment() {
    if (!commentText.trim() || submitting || !canParticipate) return;
    setSubmitting(true);
    setCommentError(null);
    try {
      const newComment = await communityBrowserService.createComment({
        postId: post.id,
        content: commentText.trim(),
        anonymous: canShowIdentity ? isAnonymous : true,
      });
      setComments((prev) => [...prev, newComment]);
      setCommentText('');
      setIsAnonymous(!canShowIdentity);
    } catch {
      setCommentError(
        isPt
          ? 'Não foi possível enviar o comentário. Verifique suas permissões de comunidade.'
          : 'No se pudo enviar el comentario. Verificá tus permisos de comunidad.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleReact() {
    setReacting(true);
    try { await onReact(post.id); } finally { setReacting(false); }
  }

  async function handleBlockComment(commentId: string) {
    await onBlock({ postId: post.id, commentId });
    await fetchComments();
  }

  const isOwnPost = Boolean(viewerPatientId && post.author_id === viewerPatientId);

  return (
    <div className="min-h-screen bg-white text-neutral-900">
      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-sky-100 bg-white">
        <div className="mx-auto flex max-w-2xl items-center gap-3 px-5 py-4">
          <button type="button" onClick={onBack} aria-label={copy.back} className="rounded-full p-2 text-neutral-500 transition-colors hover:bg-sky-50 hover:text-neutral-900">
            <ArrowLeft className="h-5 w-5" />
          </button>
          <h1 className="text-sm font-bold text-neutral-900">{copy.publication}</h1>
          <span className="ml-auto rounded-full border border-sky-200 bg-sky-50 px-2.5 py-1 text-[10px] font-semibold text-neutral-800">
            {patientCatalogText(post.group?.name, locale) || copy.general}
          </span>
        </div>
      </header>

      <main className="mx-auto max-w-2xl px-5 pb-56 pt-6">
        {/* Post content */}
        <div className="overflow-hidden rounded-2xl border border-sky-200 bg-white shadow-sm">
          <div className="p-6">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-sm font-bold ${
                  post.is_anonymous ? 'bg-neutral-100 text-neutral-500' : 'bg-sky-50 text-[#0284C7]'
                }`}>
                  {post.is_anonymous ? '?' : (post.author_display_name ?? 'P').charAt(0).toUpperCase()}
                </div>
                <div>
                  <p className={`text-sm ${post.is_anonymous ? 'font-medium italic text-neutral-500' : 'font-semibold text-neutral-900'}`}>
                    {post.is_anonymous ? copy.anonymous : post.author_display_name ?? copy.patient}
                  </p>
                  <p className="text-xs text-neutral-400">{timeAgo(post.created_at, copy)}</p>
                </div>
              </div>
              {!isOwnPost && (
                <div className="flex items-center gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => onReport({ postId: post.id })}
                    className="inline-flex items-center gap-1 rounded-full border border-sky-200 px-3 py-1 font-medium text-neutral-700 hover:bg-sky-50"
                  >
                    <Flag className="h-3 w-3" />
                    {isPt ? 'Denunciar' : 'Denunciar'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void onBlock({ postId: post.id })}
                    className="inline-flex items-center gap-1 rounded-full border border-neutral-200 px-3 py-1 font-medium text-neutral-700 hover:border-red-200 hover:text-red-700"
                  >
                    <Ban className="h-3 w-3" />
                    {isPt ? 'Bloquear' : 'Bloquear'}
                  </button>
                </div>
              )}
            </div>

            {post.title && (
              <h2 className="mt-4 text-lg font-bold text-neutral-900">{post.title}</h2>
            )}

            <p className="mt-3 whitespace-pre-line text-[15px] leading-relaxed text-neutral-700">{post.content}</p>

            {post.tags.length > 0 && (
              <div className="mt-4 flex flex-wrap gap-1.5">
                {post.tags.map((tag) => (
                  <span key={tag} className="rounded-full bg-sky-50 px-2.5 py-0.5 text-[11px] font-semibold text-[#0284C7]">
                    #{tag}
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Reactions bar */}
          <div className="flex items-center gap-5 border-t border-sky-100 px-6 py-3 text-xs text-neutral-500">
            <button
              type="button"
              onClick={handleReact}
              disabled={reacting}
              className="inline-flex items-center gap-1.5 font-semibold transition-colors hover:text-[#0EA5E9] disabled:opacity-50"
            >
              {reacting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Heart className="h-4 w-4" />}
              {post.reaction_count}
            </button>
            <span className="inline-flex items-center gap-1.5 font-medium">
              <MessageCircle className="h-4 w-4" /> {comments.length || post.comment_count}
            </span>
            <span className="inline-flex items-center gap-1.5 font-medium">
              <Eye className="h-4 w-4" /> {post.view_count}
            </span>
          </div>
        </div>

        {/* Comments section */}
        <div className="mt-6">
          <p className="text-[13px] font-semibold uppercase tracking-widest text-neutral-500">
            {copy.comments} ({comments.length || post.comment_count})
          </p>

          {loadingComments ? (
            <div className="mt-6 flex justify-center">
              <Loader2 className="h-5 w-5 animate-spin text-[#0EA5E9]" />
            </div>
          ) : comments.length === 0 ? (
            <div className="mt-6 rounded-2xl border border-dashed border-sky-200 bg-white p-8 text-center">
              <MessageCircle className="mx-auto h-6 w-6 text-[#0EA5E9]" />
              <p className="mt-2 text-sm text-neutral-500">{copy.noComments}</p>
            </div>
          ) : (
            <div className="mt-4 space-y-3">
              {comments.map((comment) => {
                const isOwnComment = Boolean(
                  comment.author_role === 'patient' && viewerPatientId && comment.author_id === viewerPatientId,
                );
                return (
                  <div
                    key={comment.id}
                    className="overflow-hidden rounded-xl border border-sky-100 bg-white shadow-sm"
                  >
                    <div className="px-4 py-3.5">
                      <div className="flex items-start gap-2.5">
                        <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                          comment.author_role === 'doctor'
                            ? 'border border-sky-200 bg-sky-50 text-[#0284C7]'
                            : 'bg-neutral-100 text-neutral-500'
                        }`}>
                          {comment.is_anonymous ? '?' : (comment.author_display_name ?? '?').charAt(0).toUpperCase()}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className={`truncate text-sm ${comment.is_anonymous ? 'font-medium italic text-neutral-500' : 'font-semibold text-neutral-900'}`}>
                              {comment.is_anonymous ? copy.anonymous : comment.author_display_name ?? copy.patient}
                            </span>
                            {comment.author_role === 'doctor' && (
                              <span className="inline-flex items-center gap-1 rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 text-[10px] font-bold text-[#0284C7]">
                                <BadgeCheck className="h-3 w-3" />
                                {isPt ? 'Profissional verificado' : 'Profesional verificado'}
                                {comment.doctor_specialty ? ` · ${patientSpecialty(comment.doctor_specialty, locale)}` : ''}
                              </span>
                            )}
                            <span className="text-xs text-neutral-400">{timeAgo(comment.created_at, copy)}</span>
                          </div>
                          {comment.author_role === 'doctor' && (
                            <p className="mt-1 text-[11px] font-medium text-neutral-500">
                              {isPt
                                ? 'Informação geral na comunidade — não substitui uma consulta nem prescrição médica.'
                                : 'Información general en la comunidad — no reemplaza una consulta ni indicación médica.'}
                            </p>
                          )}
                        </div>
                        {!isOwnComment && (
                          <div className="flex items-center gap-2 text-[11px] text-neutral-500">
                            <button
                              type="button"
                              onClick={() => onReport({ postId: post.id, commentId: comment.id })}
                              className="hover:text-neutral-900"
                              title={isPt ? 'Denunciar comentário' : 'Denunciar comentario'}
                            >
                              <Flag className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleBlockComment(comment.id)}
                              className="hover:text-red-700"
                              title={isPt ? 'Bloquear autor' : 'Bloquear autor'}
                            >
                              <Ban className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                      <p className="mt-2 text-sm leading-relaxed text-neutral-700">{comment.content}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </main>

      {/* Comment input — fixed bottom */}
      <div className="fixed bottom-0 left-0 right-0 z-40 border-t border-sky-200 bg-white">
        <div className="mx-auto max-w-2xl px-5 py-3">
          {!canParticipate ? (
            <div className="space-y-2">
              <PortalPermission scope="community" privacy={privacy} locale={locale} />
              <PermissionError privacy={privacy} locale={locale} />
            </div>
          ) : (
            <>
              <div className="flex items-end gap-3">
                <div className="min-w-0 flex-1">
                  <textarea
                    value={commentText}
                    onChange={(e) => setCommentText(e.target.value)}
                    placeholder={copy.commentPlaceholder}
                    rows={1}
                    className="w-full resize-none rounded-xl border border-sky-200 bg-white px-4 py-3 text-sm text-neutral-900 shadow-sm outline-none transition-all placeholder:text-neutral-400 focus:border-[#0EA5E9] focus:ring-2 focus:ring-sky-100"
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        void handleSubmitComment();
                      }
                    }}
                  />
                  <label className="mt-1.5 flex items-center gap-1.5 text-xs text-neutral-600">
                    <input
                      type="checkbox"
                      checked={canShowIdentity ? isAnonymous : true}
                      disabled={!canShowIdentity}
                      onChange={(e) => setIsAnonymous(e.target.checked)}
                      className="rounded border-sky-300 accent-[#0EA5E9]"
                    />
                    {copy.anonymousLabel}
                    {!canShowIdentity && (
                      <span className="text-neutral-500">
                        ({isPt ? 'habilite a permissão de nome no perfil para publicar com seu nome' : 'habilitá el permiso de nombre en tu perfil para publicar con tu nombre'})
                      </span>
                    )}
                  </label>
                </div>
                <button
                  type="button"
                  onClick={() => void handleSubmitComment()}
                  disabled={!commentText.trim() || submitting}
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#0EA5E9] text-[#050505] shadow-sm transition-all hover:bg-[#38BDF8] active:scale-95 disabled:opacity-40"
                >
                  {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                </button>
              </div>
              {commentError && <p role="alert" className="mt-2 text-xs font-medium text-red-700">{commentError}</p>}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/* ─── Main Community Page ─── */

export default function CommunityPage({ locale }: { locale?: Locale }) {
  const effectiveLocale = resolveClientLocale(locale);
  const isPt = effectiveLocale === 'pt';
  const { dict } = getClientI18n(effectiveLocale);
  const copy = dict.patientPortal.community;
  const privacy = usePortalPrivacy(effectiveLocale);
  const canParticipate = privacy.allowed('community');
  const canShowIdentity = privacy.allowed('identity');

  const {
    viewerPatientId,
    loading,
    primaryError,
    activeGroupId,
    setActiveGroupId,
    sortBy,
    setSortBy,
    groups,
    memberships,
    posts,
    recommendedGroups,
    promptSuggestions,
    createPost,
    reactToPost,
    reloadFeed,
  } = usePatientCommunityPage(effectiveLocale);

  const [showComposer, setShowComposer] = useState(false);
  const [composerGroupId, setComposerGroupId] = useState('');
  const [newTitle, setNewTitle] = useState('');
  const [newContent, setNewContent] = useState('');
  const [isAnonymous, setIsAnonymous] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [composerError, setComposerError] = useState<string | null>(null);
  const [selectedPost, setSelectedPost] = useState<CommunityPost | null>(null);
  const [reportTarget, setReportTarget] = useState<{ postId: string; commentId?: string } | null>(null);
  const [safetyNotice, setSafetyNotice] = useState<string | null>(null);

  const membershipSet = useMemo(
    () => new Set(memberships.map((m) => m.group_id)),
    [memberships],
  );

  function openComposer(input?: { groupId?: string; content?: string }) {
    setComposerGroupId(input?.groupId ?? activeGroupId ?? recommendedGroups[0]?.id ?? groups[0]?.id ?? '');
    setNewContent(input?.content ?? '');
    setNewTitle('');
    setIsAnonymous(!canShowIdentity);
    setComposerError(null);
    setShowComposer(true);
  }

  async function handleSubmitPost() {
    if (!composerGroupId || !newContent.trim() || !canParticipate) return;
    setSubmitting(true);
    setComposerError(null);
    try {
      await createPost({
        groupId: composerGroupId,
        title: newTitle.trim() || undefined,
        content: newContent.trim(),
        anonymous: canShowIdentity ? isAnonymous : true,
      });
      setShowComposer(false);
      setNewTitle('');
      setNewContent('');
      setIsAnonymous(true);
    } catch {
      setComposerError(
        isPt
          ? 'Não foi possível publicar. Confirme suas permissões de comunidade e tente novamente.'
          : 'No se pudo publicar. Confirmá tus permisos de comunidad e intentá nuevamente.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleBlockAuthor(target: { postId: string; commentId?: string }) {
    try {
      await communityBrowserService.blockAuthor(target);
      setSafetyNotice(
        isPt
          ? 'Autor bloqueado. As publicações e comentários dessa conta não aparecerão mais para você.'
          : 'Autor bloqueado. Las publicaciones y comentarios de esa cuenta ya no aparecerán para vos.',
      );
      if (selectedPost && !target.commentId && selectedPost.id === target.postId) {
        setSelectedPost(null);
      }
      await reloadFeed();
    } catch {
      setSafetyNotice(
        isPt
          ? 'Não foi possível bloquear esta conta agora.'
          : 'No se pudo bloquear esta cuenta en este momento.',
      );
    }
  }

  function handleReportSubmitted(record: CommunitySafetyRecord) {
    setReportTarget(null);
    const ref = record.id.slice(0, 8);
    setSafetyNotice(
      isPt
        ? `Denúncia registrada (${ref}). Nossa moderação revisará o conteúdo dentro do prazo de resposta.`
        : `Denuncia registrada (${ref}). Nuestro equipo de moderación revisará el contenido dentro del plazo de respuesta.`,
    );
  }

  /* ─── Post Detail View ─── */
  if (selectedPost) {
    return (
      <>
        <PostDetailView
          copy={copy}
          post={selectedPost}
          viewerPatientId={viewerPatientId}
          locale={effectiveLocale}
          privacy={privacy}
          onBack={() => setSelectedPost(null)}
          onReact={reactToPost}
          onReport={setReportTarget}
          onBlock={handleBlockAuthor}
        />
        {reportTarget && (
          <ReportModal
            target={reportTarget}
            locale={effectiveLocale}
            onClose={() => setReportTarget(null)}
            onSubmitted={handleReportSubmitted}
          />
        )}
      </>
    );
  }

  /* ─── Loading ─── */
  if (loading) {
    return (
      <div className="min-h-screen bg-white">
        <div className="flex min-h-[50vh] items-center justify-center">
          <Loader2 className="h-8 w-8 animate-spin text-[#0EA5E9]" />
        </div>
      </div>
    );
  }

  /* ─── Feed View ─── */
  return (
    <div className="min-h-screen bg-white text-neutral-900">
      {/* Hero Header */}
      <section className="border-b border-sky-200 bg-white px-6 pb-10 pt-10 lg:px-12">
        <div className="mx-auto max-w-5xl">
          <div className="flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-sky-200 bg-sky-50 px-3 py-1.5 text-xs font-semibold text-neutral-900">
                <Users className="size-3.5 text-[#0EA5E9]" />
                {copy.eyebrow}
              </div>
              <h1 className="mb-3 text-3xl font-bold leading-tight text-neutral-900 lg:text-4xl">{copy.title}</h1>
              <p className="max-w-lg text-base text-neutral-600">{copy.description}</p>
              <p className="mt-2 text-sm text-neutral-600">{dict.patientPortal.communityOriginal}</p>
            </div>
            <button
              type="button"
              onClick={() => openComposer()}
              className="inline-flex items-center justify-center gap-2 rounded-full bg-[#0EA5E9] px-6 py-3 font-semibold text-[#050505] shadow-sm transition-all hover:bg-[#38BDF8]"
            >
              <Plus className="size-4" />
              {copy.publish}
            </button>
          </div>
        </div>
      </section>

      <main className="mx-auto max-w-4xl space-y-6 px-6 pb-28 pt-6 lg:px-12">
        {/* Privacy, Visibility, Consent & Moderation Rules */}
        <section className="space-y-3 rounded-2xl border border-sky-200 bg-sky-50/50 p-5 text-sm text-neutral-800">
          <div className="flex items-start gap-2.5">
            <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[#0EA5E9]" aria-hidden="true" />
            <p className="leading-6">
              {isPt
                ? 'Visibilidade na comunidade: o que você publicar fica visível apenas para membros autenticados do grupo. Seu prontuário, saúde mental, saúde reprodutiva e dados de contato nunca são compartilhados aqui. Por padrão você participa como Anônimo.'
                : 'Visibilidad en comunidad: lo que publiques solo es visible para miembros autenticados del grupo. Tu historia clínica, salud mental, salud reproductiva y datos de contacto nunca se comparten acá. Por defecto participás como Anónimo.'}
              {' '}
              <a
                href="/patients/profile#privacy"
                className="font-semibold text-neutral-900 underline decoration-[#0EA5E9] decoration-2 underline-offset-2 hover:text-neutral-700"
              >
                {isPt ? 'Gerenciar permissões' : 'Gestionar permisos'}
              </a>
            </p>
          </div>

          <details className="rounded-xl border border-sky-200 bg-white p-3.5">
            <summary className="cursor-pointer font-semibold text-neutral-900 hover:text-neutral-700">
              {isPt ? 'Permissões de participação e identidade na comunidade' : 'Permisos de participación e identidad en comunidad'}
            </summary>
            <div className="mt-3 space-y-2">
              <PortalPermission scope="community" privacy={privacy} locale={effectiveLocale} />
              <PortalPermission scope="identity" privacy={privacy} locale={effectiveLocale} />
              <PermissionError privacy={privacy} locale={effectiveLocale} />
            </div>
          </details>

          <details className="rounded-xl border border-sky-100 bg-white p-3.5 text-xs leading-5 text-neutral-700">
            <summary className="cursor-pointer text-sm font-semibold text-neutral-900 hover:text-neutral-700">
              {isPt ? 'Regras de moderação e segurança da comunidade' : 'Reglas de moderación y seguridad de la comunidad'}
            </summary>
            <ul className="mt-3 list-disc space-y-1.5 pl-5">
              <li>
                {isPt
                  ? 'É proibido expor dados de saúde, documentos ou identidade de terceiros sem consentimento.'
                  : 'Está prohibido exponer datos de salud, documentos o identidad de terceros sin consentimiento.'}
              </li>
              <li>
                {isPt
                  ? 'É proibida a venda, troca ou indicação comercial de medicamentos.'
                  : 'Está prohibida la venta, intercambio o promoción comercial de medicamentos.'}
              </li>
              <li>
                {isPt
                  ? 'Não faça diagnósticos definitivos nem substitua orientações médicas. Respostas de profissionais verificados são informações gerais e não equivalem a uma consulta.'
                  : 'No emitas diagnósticos definitivos ni reemplaces indicaciones médicas. Las respuestas de profesionales verificados son información general y no equivalen a una consulta.'}
              </li>
              <li>
                {isPt
                  ? 'Não toleramos assédio, discriminação ou estigma. Use Denunciar ou Bloquear diretamente em qualquer publicação ou comentário.'
                  : 'No toleramos acoso, discriminación ni estigma. Usá Denunciar o Bloquear directamente en cualquier publicación o comentario.'}
              </li>
              <li>
                {isPt
                  ? 'Prazo de moderação: denúncias de exposição de dados de saúde são analisadas em até 4 horas; demais denúncias em até 24 horas.'
                  : 'Plazo de moderación: las denuncias por exposición de datos de salud se revisan en hasta 4 horas; el resto en hasta 24 horas.'}
              </li>
              <li>
                {isPt
                  ? 'Menores de idade só podem participar com consentimento verificado do responsável legal, conforme a legislação local (LGPD/ECA no Brasil e Ley 26.529/CCyC na Argentina).'
                  : 'Menores de edad solo pueden participar con consentimiento verificado de su representante legal, según la legislación local (Ley 26.529/CCyC en Argentina y LGPD/ECA en Brasil).'}
              </li>
            </ul>
          </details>
        </section>

        {safetyNotice && (
          <div role="status" className="flex items-center justify-between gap-3 rounded-xl border border-sky-200 bg-sky-50 p-3.5 text-sm text-neutral-900">
            <span>{safetyNotice}</span>
            <button
              type="button"
              onClick={() => setSafetyNotice(null)}
              aria-label={isPt ? 'Fechar aviso' : 'Cerrar aviso'}
              className="rounded-full p-1 text-neutral-500 hover:bg-white hover:text-neutral-900"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {primaryError && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{primaryError}</div>
        )}

        {/* Groups — horizontal scroll chips */}
        <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-none">
          <button
            type="button"
            onClick={() => setActiveGroupId(null)}
            className={`shrink-0 rounded-full px-4 py-2 text-sm font-semibold transition-all ${
              activeGroupId === null
                ? 'bg-[#0EA5E9] text-[#050505] shadow-sm'
                : 'border border-sky-200 bg-white text-neutral-700 hover:bg-sky-50'
            }`}
          >
            {copy.allGroups}
          </button>
          {groups.map((group) => (
            <button
              key={group.id}
              type="button"
              onClick={() => setActiveGroupId(group.id)}
              className={`shrink-0 rounded-full px-4 py-2 text-sm font-semibold transition-all ${
                activeGroupId === group.id
                  ? 'bg-[#0EA5E9] text-[#050505] shadow-sm'
                  : membershipSet.has(group.id)
                    ? 'border border-sky-300 bg-sky-50 text-[#0284C7]'
                    : 'border border-sky-200 bg-white text-neutral-700 hover:bg-sky-50'
              }`}
            >
              {patientCatalogText(group.name, effectiveLocale)}
            </button>
          ))}
        </div>

        {/* Recommended groups */}
        {recommendedGroups.length > 0 && !activeGroupId && (
          <div className="space-y-2.5">
            <p className="text-[11px] font-semibold uppercase tracking-widest text-neutral-500">{copy.suggested}</p>
            <div className="flex gap-3 overflow-x-auto pb-1 scrollbar-none">
              {recommendedGroups.slice(0, 3).map((group) => (
                <button
                  key={group.id}
                  type="button"
                  onClick={() => setActiveGroupId(group.id)}
                  className="w-56 shrink-0 overflow-hidden rounded-2xl border border-sky-100 bg-white p-4 text-left shadow-sm transition-all hover:border-sky-300 hover:shadow-md active:scale-[0.98]"
                >
                  <p className="line-clamp-2 h-10 text-sm font-bold text-neutral-900">{patientCatalogText(group.name, effectiveLocale)}</p>
                  <div className="mt-2.5 flex items-center gap-2.5 text-xs text-neutral-500">
                    <Users className="h-3 w-3" /> {group.member_count}
                    <MessageCircle className="ml-1 h-3 w-3" /> {group.post_count}
                  </div>
                  {group.reason && (
                    <p className="mt-2 truncate text-xs font-medium text-[#0284C7]">{group.reason}</p>
                  )}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Sort */}
        <div className="flex gap-2">
          {(['recent', 'popular'] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setSortBy(s)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all ${
                sortBy === s
                  ? 'bg-[#0EA5E9] text-[#050505]'
                  : 'border border-sky-200 bg-white text-neutral-600 hover:bg-sky-50'
              }`}
            >
              {s === 'recent' ? copy.recent : copy.popular}
            </button>
          ))}
        </div>

        {/* Quick prompts */}
        {promptSuggestions.length > 0 && posts.length === 0 && (
          <div className="space-y-2">
            {promptSuggestions.slice(0, 2).map((prompt) => (
              <button
                key={prompt.id}
                type="button"
                onClick={() => openComposer({ groupId: prompt.groupId, content: prompt.content })}
                className="w-full rounded-xl border border-sky-100 bg-white p-4 text-left shadow-sm transition-all hover:border-sky-300 hover:shadow-md"
              >
                <p className="text-sm font-semibold text-neutral-900">{prompt.title}</p>
              </button>
            ))}
          </div>
        )}

        {/* Feed */}
        <div className="space-y-3">
          {posts.length > 0 ? (
            posts.map((post) => (
              <PostCard
                key={post.id}
                post={post}
                isOwnPost={Boolean(viewerPatientId && post.author_id === viewerPatientId)}
                locale={effectiveLocale}
                onReact={reactToPost}
                copy={copy}
                onOpen={setSelectedPost}
                onReport={(postId) => setReportTarget({ postId })}
                onBlock={(postId) => handleBlockAuthor({ postId })}
              />
            ))
          ) : (
            <div className="rounded-2xl border border-dashed border-sky-200 bg-white p-10 text-center">
              <Users className="mx-auto h-8 w-8 text-[#0EA5E9]" />
              <p className="mt-3 text-sm font-medium text-neutral-600">{copy.noPosts}</p>
              <button
                type="button"
                onClick={() => openComposer()}
                className="mt-3 text-sm font-bold text-[#0284C7] transition-colors hover:text-[#0EA5E9]"
              >
                {copy.firstToShare}
              </button>
            </div>
          )}
        </div>
      </main>

      {/* Composer modal */}
      {showComposer && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 backdrop-blur-sm sm:items-center sm:p-4">
          <div className="absolute inset-0" onClick={() => setShowComposer(false)} />
          <div className="relative w-full max-w-lg rounded-t-2xl border border-sky-200 bg-white p-6 shadow-xl sm:rounded-2xl">
            <div className="mb-5 flex items-center justify-between">
              <h2 className="text-lg font-bold text-neutral-900">{copy.newPublication}</h2>
              <button type="button" onClick={() => setShowComposer(false)} className="rounded-full p-2 text-neutral-400 hover:bg-sky-50 hover:text-neutral-900">
                <X className="h-5 w-5" />
              </button>
            </div>

            {!canParticipate ? (
              <div className="space-y-3">
                <p className="text-sm text-neutral-700">
                  {isPt
                    ? 'Antes de publicar na comunidade, confirme sua autorização de participação abaixo. Você pode revogar quando quiser.'
                    : 'Antes de publicar en la comunidad, confirmá tu autorización de participación abajo. Podés revocarla cuando quieras.'}
                </p>
                <PortalPermission scope="community" privacy={privacy} locale={effectiveLocale} />
                <PortalPermission scope="identity" privacy={privacy} locale={effectiveLocale} />
                <PermissionError privacy={privacy} locale={effectiveLocale} />
              </div>
            ) : (
              <>
                <div className="space-y-3">
                  <select
                    value={composerGroupId}
                    onChange={(e) => setComposerGroupId(e.target.value)}
                    className="w-full rounded-xl border border-sky-200 bg-white px-4 py-3 text-sm text-neutral-900 shadow-sm outline-none transition-all focus:border-[#0EA5E9] focus:ring-2 focus:ring-sky-100"
                  >
                    <option value="">{copy.chooseGroup}</option>
                    {groups.map((g: CommunityGroup) => (
                      <option key={g.id} value={g.id}>{patientCatalogText(g.name, effectiveLocale)}</option>
                    ))}
                  </select>

                  <input
                    type="text"
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    placeholder={copy.titlePlaceholder}
                    className="w-full rounded-xl border border-sky-200 px-4 py-3 text-sm text-neutral-900 shadow-sm outline-none transition-all placeholder:text-neutral-400 focus:border-[#0EA5E9] focus:ring-2 focus:ring-sky-100"
                  />

                  <textarea
                    value={newContent}
                    onChange={(e) => setNewContent(e.target.value)}
                    rows={4}
                    placeholder={copy.experiencePlaceholder}
                    className="w-full resize-none rounded-xl border border-sky-200 px-4 py-3 text-sm leading-relaxed text-neutral-900 shadow-sm outline-none transition-all placeholder:text-neutral-400 focus:border-[#0EA5E9] focus:ring-2 focus:ring-sky-100"
                  />

                  <label className="flex items-start gap-2 text-sm text-neutral-700">
                    <input
                      type="checkbox"
                      checked={canShowIdentity ? isAnonymous : true}
                      disabled={!canShowIdentity}
                      onChange={(e) => setIsAnonymous(e.target.checked)}
                      className="mt-1 rounded border-sky-300 accent-[#0EA5E9]"
                    />
                    <span>
                      {copy.publishAnonymously}
                      {!canShowIdentity && (
                        <small className="block text-xs text-neutral-500">
                          {isPt
                            ? 'Publicação anônima ativa por padrão. Para mostrar seu nome, ative a permissão de identidade.'
                            : 'Publicación anónima activa por defecto. Para mostrar tu nombre, activá el permiso de identidad.'}
                        </small>
                      )}
                    </span>
                  </label>

                  <p className="rounded-xl border border-sky-100 bg-sky-50 p-3 text-xs text-neutral-700">
                    {isPt
                      ? 'Lembrete de privacidade: não inclua CPF, telefone, documentos, endereços ou dados clínicos de terceiros.'
                      : 'Recordatorio de privacidad: no incluyas DNI, teléfono, documentos, direcciones ni datos clínicos de terceros.'}
                  </p>

                  {composerError && <p role="alert" className="text-xs font-medium text-red-700">{composerError}</p>}
                </div>

                <div className="mt-5 flex justify-end">
                  <button
                    type="button"
                    onClick={() => void handleSubmitPost()}
                    disabled={!composerGroupId || !newContent.trim() || submitting}
                    className="inline-flex items-center gap-2 rounded-full bg-[#0EA5E9] px-6 py-3 text-sm font-bold text-[#050505] shadow-sm transition-all hover:bg-[#38BDF8] active:scale-[0.97] disabled:opacity-50"
                  >
                    {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                    {copy.publish}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {reportTarget && (
        <ReportModal
          target={reportTarget}
          locale={effectiveLocale}
          onClose={() => setReportTarget(null)}
          onSubmitted={handleReportSubmitted}
        />
      )}
    </div>
  );
}
