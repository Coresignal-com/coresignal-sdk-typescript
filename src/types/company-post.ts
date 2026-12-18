// Generated from the public Coresignal API specification. Do not edit.

export interface CommentItem {
  full_name?: string | null;
  headline?: string | null;
  profile_url?: string | null;
  body?: string | null;
  reaction_count?: number | null;
  date_published?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
  deleted?: number | null;
}

export interface MentionItem {
  full_name?: string | null;
  url?: string | null;
}

export interface PostCompanyFilters {
  /** Professional network URL of the company that authored the post. Takes the full URL; a shorthand name does not match. */
  company_url?: string;
  /** Text in the body of the company post. E.g.: 'hiring'; '(product launch) OR announcement' */
  article_body?: string;
  /** Professional network profile URL of a commenter on the post. Takes the full URL; a shorthand name does not match. */
  comments_profile_url?: string;
  /** Text in the body of a comment on the post. E.g.: 'congratulations'; '(great news) OR welcome' */
  comments_body?: string;
  /** Date when the post was published. Greater (or equal) than {value}. Format: YYYY-MM-DD. E.g.: 2021-02-26 */
  date_published_gte?: string;
  /** Date when the post was published. Less (or equal) than {value}. Format: YYYY-MM-DD. E.g.: 2021-02-26 */
  date_published_lte?: string;
}

export interface PostCompanyResponseModel {
  id?: number | null;
  url?: string | null;
  company_id?: number | null;
  company_source_id?: number | null;
  company_name?: string | null;
  company_url?: string | null;
  company_headline?: string | null;
  company_logo_url?: string | null;
  company_posts_count?: number | null;
  follower_count?: number | null;
  date_published?: string | null;
  created_at?: string | null;
  deleted?: number | null;
  updated_at?: string | null;
  processed_at?: string | null;
  received_at?: string | null;
  article_body?: string | null;
  image_url?: string | null;
  hashtags?: string[] | null;
  mentions?: MentionItem[] | null;
  reaction_count?: number | null;
  comment_count?: number | null;
  comments?: CommentItem[] | null;
  reshared_post?: ResharedPostItem | null;
}

export interface ResharedPostItem {
  id?: string | null;
  url?: string | null;
  author_name?: string | null;
  author_profile_url?: string | null;
  article_body?: string | null;
  image_url?: string[] | null;
  hashtags?: string[] | null;
  date_published?: string | null;
  company_id?: number | null;
}
