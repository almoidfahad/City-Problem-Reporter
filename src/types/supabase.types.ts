/**
 * Database types for the City Problem Reporter schema (supabase/schema.sql).
 *
 * Hand-written in the same shape that `supabase gen types typescript` produces,
 * so the typed client (`createClient<Database>`) gets full inference for
 * `.from('table')`, filters, inserts and embedded relations.
 */

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

// ─── Enums ──────────────────────────────────────────────────────────────────
export type UserRole = 'CITIZEN' | 'ADMIN';
export type ComplaintCategory = 'POTHOLE' | 'GARBAGE' | 'WATERLOGGING' | 'STREETLIGHT' | 'SEWAGE' | 'OTHER';
export type ComplaintStatus = 'PENDING' | 'IN_PROGRESS' | 'RESOLVED' | 'REJECTED';
export type ComplaintPriority = 'LOW' | 'MEDIUM' | 'HIGH';
/** Roles stored in chat_messages (mirrors the OpenAI chat roles we persist). */
export type ChatRole = 'user' | 'assistant' | 'system' | 'tool';

export const USER_ROLES = ['CITIZEN', 'ADMIN'] as const satisfies readonly UserRole[];
export const COMPLAINT_CATEGORIES = [
  'POTHOLE',
  'GARBAGE',
  'WATERLOGGING',
  'STREETLIGHT',
  'SEWAGE',
  'OTHER',
] as const satisfies readonly ComplaintCategory[];
export const COMPLAINT_STATUSES = ['PENDING', 'IN_PROGRESS', 'RESOLVED', 'REJECTED'] as const satisfies readonly ComplaintStatus[];
export const COMPLAINT_PRIORITIES = ['LOW', 'MEDIUM', 'HIGH'] as const satisfies readonly ComplaintPriority[];

// ─── Database definition ────────────────────────────────────────────────────
export type Database = {
  public: {
    Tables: {
      users: {
        Row: {
          id: string;
          name: string;
          email: string;
          password: string;
          phone: string | null;
          role: UserRole;
          avatar_url: string | null;
          is_banned: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          email: string;
          password: string;
          phone?: string | null;
          role?: UserRole;
          avatar_url?: string | null;
          is_banned?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          name?: string;
          email?: string;
          password?: string;
          phone?: string | null;
          role?: UserRole;
          avatar_url?: string | null;
          is_banned?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      complaints: {
        Row: {
          id: string;
          title: string;
          description: string;
          category: ComplaintCategory;
          status: ComplaintStatus;
          priority: ComplaintPriority;
          image_url: string | null;
          latitude: number;
          longitude: number;
          address: string | null;
          admin_note: string | null;
          user_id: string;
          created_at: string;
          updated_at: string;
          resolved_at: string | null;
        };
        Insert: {
          id?: string;
          title: string;
          description: string;
          category: ComplaintCategory;
          status?: ComplaintStatus;
          priority?: ComplaintPriority;
          image_url?: string | null;
          latitude: number;
          longitude: number;
          address?: string | null;
          admin_note?: string | null;
          user_id: string;
          created_at?: string;
          updated_at?: string;
          resolved_at?: string | null;
        };
        Update: {
          id?: string;
          title?: string;
          description?: string;
          category?: ComplaintCategory;
          status?: ComplaintStatus;
          priority?: ComplaintPriority;
          image_url?: string | null;
          latitude?: number;
          longitude?: number;
          address?: string | null;
          admin_note?: string | null;
          user_id?: string;
          created_at?: string;
          updated_at?: string;
          resolved_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'complaints_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'users';
            referencedColumns: ['id'];
          },
        ];
      };
      status_logs: {
        Row: {
          id: string;
          complaint_id: string;
          from_status: ComplaintStatus | null;
          to_status: ComplaintStatus;
          note: string | null;
          changed_by: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          complaint_id: string;
          from_status?: ComplaintStatus | null;
          to_status: ComplaintStatus;
          note?: string | null;
          changed_by?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          complaint_id?: string;
          from_status?: ComplaintStatus | null;
          to_status?: ComplaintStatus;
          note?: string | null;
          changed_by?: string | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'status_logs_complaint_id_fkey';
            columns: ['complaint_id'];
            isOneToOne: false;
            referencedRelation: 'complaints';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'status_logs_changed_by_fkey';
            columns: ['changed_by'];
            isOneToOne: false;
            referencedRelation: 'users';
            referencedColumns: ['id'];
          },
        ];
      };
      refresh_tokens: {
        Row: {
          id: string;
          user_id: string;
          token_hash: string;
          user_agent: string | null;
          ip: string | null;
          expires_at: string;
          revoked_at: string | null;
          replaced_by: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          token_hash: string;
          user_agent?: string | null;
          ip?: string | null;
          expires_at: string;
          revoked_at?: string | null;
          replaced_by?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          token_hash?: string;
          user_agent?: string | null;
          ip?: string | null;
          expires_at?: string;
          revoked_at?: string | null;
          replaced_by?: string | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'refresh_tokens_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'users';
            referencedColumns: ['id'];
          },
        ];
      };
      admin_logs: {
        Row: {
          id: string;
          admin_id: string | null;
          action: string;
          target_type: string;
          target_id: string | null;
          details: Json;
          created_at: string;
        };
        Insert: {
          id?: string;
          admin_id?: string | null;
          action: string;
          target_type: string;
          target_id?: string | null;
          details?: Json;
          created_at?: string;
        };
        Update: {
          id?: string;
          admin_id?: string | null;
          action?: string;
          target_type?: string;
          target_id?: string | null;
          details?: Json;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'admin_logs_admin_id_fkey';
            columns: ['admin_id'];
            isOneToOne: false;
            referencedRelation: 'users';
            referencedColumns: ['id'];
          },
        ];
      };
      chat_sessions: {
        Row: {
          id: string;
          user_id: string | null;
          state: Json;
          complaint_id: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id?: string | null;
          state?: Json;
          complaint_id?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string | null;
          state?: Json;
          complaint_id?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'chat_sessions_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'users';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'chat_sessions_complaint_id_fkey';
            columns: ['complaint_id'];
            isOneToOne: false;
            referencedRelation: 'complaints';
            referencedColumns: ['id'];
          },
        ];
      };
      chat_messages: {
        Row: {
          id: string;
          session_id: string;
          role: ChatRole;
          content: string;
          tool_calls: Json | null;
          meta: Json | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          session_id: string;
          role: ChatRole;
          content: string;
          tool_calls?: Json | null;
          meta?: Json | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          session_id?: string;
          role?: ChatRole;
          content?: string;
          tool_calls?: Json | null;
          meta?: Json | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'chat_messages_session_id_fkey';
            columns: ['session_id'];
            isOneToOne: false;
            referencedRelation: 'chat_sessions';
            referencedColumns: ['id'];
          },
        ];
      };
    };
    Views: { [_ in never]: never };
    Functions: { [_ in never]: never };
    Enums: {
      user_role: UserRole;
      complaint_category: ComplaintCategory;
      complaint_status: ComplaintStatus;
      complaint_priority: ComplaintPriority;
    };
    CompositeTypes: { [_ in never]: never };
  };
};

// ─── Convenience aliases ────────────────────────────────────────────────────
type Tables = Database['public']['Tables'];

export type User = Tables['users']['Row'];
export type UserInsert = Tables['users']['Insert'];
export type UserUpdate = Tables['users']['Update'];

export type Complaint = Tables['complaints']['Row'];
export type ComplaintInsert = Tables['complaints']['Insert'];
export type ComplaintUpdate = Tables['complaints']['Update'];

export type StatusLog = Tables['status_logs']['Row'];
export type StatusLogInsert = Tables['status_logs']['Insert'];
export type StatusLogUpdate = Tables['status_logs']['Update'];

export type RefreshToken = Tables['refresh_tokens']['Row'];
export type AdminLog = Tables['admin_logs']['Row'];
export type AdminLogInsert = Tables['admin_logs']['Insert'];

export type ChatSession = Tables['chat_sessions']['Row'];
export type ChatMessage = Tables['chat_messages']['Row'];
export type ChatMessageInsert = Tables['chat_messages']['Insert'];

/** User object that is safe to send to clients (no password hash). */
export type PublicUser = Omit<User, 'password'>;

/** Minimal reporter info attached to complaints. */
export interface ReporterInfo {
  id: string;
  name: string;
  avatar_url: string | null;
}

/** Complaint joined with its reporter. */
export interface ComplaintWithReporter extends Complaint {
  reporter: ReporterInfo | null;
}

/** Status log joined with the user who made the change. */
export interface StatusLogWithActor extends StatusLog {
  actor: { id: string; name: string; role: UserRole } | null;
}

/** Full complaint detail (reporter + timeline). */
export interface ComplaintDetail extends ComplaintWithReporter {
  logs: StatusLogWithActor[];
}
