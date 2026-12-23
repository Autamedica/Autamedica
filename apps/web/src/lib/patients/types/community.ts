export type CommunitySortBy = 'recent' | 'popular';

export interface CommunityGroup {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  category: string | null;
  member_count: number;
  post_count: number;
  icon: string | null;
  tags: string[];
}

export interface CommunityMembership {
  id: string;
  group_id: string;
  patient_id: string;
  status: string;
  role: string | null;
  post_count: number;
  comment_count: number;
  helpful_reactions_received: number;
  last_active: string | null;
}

export interface CommunityPost {
  id: string;
  group_id: string;
  author_id: string;
  author_display_name: string | null;
  is_anonymous: boolean;
  title: string;
  content: string;
  tags: string[];
  moderation_status: string;
  reaction_count: number;
  comment_count: number;
  view_count: number;
  created_at: string;
  updated_at: string;
  group?: CommunityGroup | null;
  viewer_has_commented?: boolean;
}

export interface CommunityOverview {
  viewer: {
    userId: string;
    patientId: string;
  };
  groups: CommunityGroup[];
  memberships: CommunityMembership[];
  posts: CommunityPost[];
}

export interface CreateCommunityPostInput {
  groupId: string;
  title?: string;
  content: string;
  anonymous?: boolean;
  tags?: string[];
}

export interface AddCommunityReactionInput {
  postId: string;
  reactionType: string;
}

export interface CreateCommunityCommentInput {
  postId: string;
  content: string;
  anonymous?: boolean;
}

export interface UpdateCommunityPostInput {
  title?: string;
  content?: string;
  tags?: string[];
}

export interface AddCommentReactionInput {
  commentId: string;
  reactionType: string;
}

export interface CommunityComment {
  id: string;
  post_id: string;
  author_id: string;
  author_display_name: string | null;
  author_role: 'patient' | 'doctor';
  doctor_specialty: string | null;
  content: string;
  is_anonymous: boolean;
  reaction_count: number;
  created_at: string;
  post_title: string | null;
}

export type CommunitySafetyReason = 'privacy' | 'harassment' | 'sales' | 'diagnosis' | 'other';

export interface CommunitySafetyRecord {
  id: string;
  action: 'block' | 'report';
  post_id: string;
  comment_id: string | null;
  reason: CommunitySafetyReason | null;
  status: 'open' | 'reviewing' | 'removed' | 'dismissed';
  created_at: string;
  updated_at: string;
  due_at: string | null;
}
