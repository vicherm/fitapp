export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  public: {
    Tables: {
      sync_revisions: {
        Row: { user_id: string; revision: number }
        Insert: { user_id: string; revision?: number }
        Update: { user_id?: string; revision?: number }
        Relationships: []
      }
      settings: {
        Row: {
          workout_comment_options: string[]
          sync_cooldown_seconds: number
          server_revision: number
          id: string
          is_deleted: boolean
          user_id: string
          gym_detection_radius: number
          theme: 'dark'
          created_at: string
          updated_at: string
        }
        Insert: {
          workout_comment_options?: string[]
          sync_cooldown_seconds?: number
          server_revision?: number
          id?: string
          is_deleted?: boolean
          user_id?: string
          gym_detection_radius?: number
          theme?: 'dark'
          created_at?: string
          updated_at?: string
        }
        Update: {
          workout_comment_options?: string[]
          sync_cooldown_seconds?: number
          server_revision?: number
          id?: string
          is_deleted?: boolean
          user_id?: string
          gym_detection_radius?: number
          theme?: 'dark'
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      body_part_groups: {
        Row: {
          server_revision: number
          id: string
          is_deleted: boolean
          user_id: string
          name: string
          created_at: string
          updated_at: string
        }
        Insert: {
          server_revision?: number
          id?: string
          is_deleted?: boolean
          user_id?: string
          name: string
          created_at?: string
          updated_at?: string
        }
        Update: {
          server_revision?: number
          id?: string
          is_deleted?: boolean
          user_id?: string
          name?: string
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      gyms: {
        Row: {
          server_revision: number
          id: string
          is_deleted: boolean
          user_id: string
          name: string
          abbreviation: string
          latitude: number
          longitude: number
          created_at: string
          updated_at: string
        }
        Insert: {
          server_revision?: number
          id?: string
          is_deleted?: boolean
          user_id?: string
          name: string
          abbreviation: string
          latitude: number
          longitude: number
          created_at?: string
          updated_at?: string
        }
        Update: {
          server_revision?: number
          id?: string
          is_deleted?: boolean
          user_id?: string
          name?: string
          abbreviation?: string
          latitude?: number
          longitude?: number
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      exercises: {
        Row: {
          server_revision: number
          id: string
          is_deleted: boolean
          user_id: string
          body_part_group_id: string
          name: string
          machine: boolean
          exercise_type: 'standard' | 'timed' | 'distance'
          notes: string | null
          strava_exercise_type: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          server_revision?: number
          id?: string
          is_deleted?: boolean
          user_id?: string
          body_part_group_id: string
          name: string
          machine?: boolean
          exercise_type?: 'standard' | 'timed' | 'distance'
          notes?: string | null
          strava_exercise_type?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          server_revision?: number
          id?: string
          is_deleted?: boolean
          user_id?: string
          body_part_group_id?: string
          name?: string
          machine?: boolean
          exercise_type?: 'standard' | 'timed' | 'distance'
          notes?: string | null
          strava_exercise_type?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'exercises_body_part_group_id_user_id_fkey'
            columns: ['body_part_group_id', 'user_id']
            isOneToOne: false
            referencedRelation: 'body_part_groups'
            referencedColumns: ['id', 'user_id']
          },
        ]
      }
      workouts: {
        Row: {
          server_revision: number
          id: string
          is_deleted: boolean
          user_id: string
          gym_id: string | null
          note: string | null
          start_time: string
          end_time: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          server_revision?: number
          id?: string
          is_deleted?: boolean
          user_id?: string
          gym_id?: string | null
          note?: string | null
          start_time: string
          end_time?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          server_revision?: number
          id?: string
          is_deleted?: boolean
          user_id?: string
          gym_id?: string | null
          note?: string | null
          start_time?: string
          end_time?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'workouts_gym_id_user_id_fkey'
            columns: ['gym_id', 'user_id']
            isOneToOne: false
            referencedRelation: 'gyms'
            referencedColumns: ['id', 'user_id']
          },
        ]
      }
      workout_exercises: {
        Row: {
          comment: string | null
          server_revision: number
          id: string
          is_deleted: boolean
          user_id: string
          workout_id: string
          exercise_id: string
          exercise_order: number
          created_at: string
          updated_at: string
        }
        Insert: {
          comment?: string | null
          server_revision?: number
          id?: string
          is_deleted?: boolean
          user_id?: string
          workout_id: string
          exercise_id: string
          exercise_order: number
          created_at?: string
          updated_at?: string
        }
        Update: {
          comment?: string | null
          server_revision?: number
          id?: string
          is_deleted?: boolean
          user_id?: string
          workout_id?: string
          exercise_id?: string
          exercise_order?: number
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'workout_exercises_workout_id_user_id_fkey'
            columns: ['workout_id', 'user_id']
            isOneToOne: false
            referencedRelation: 'workouts'
            referencedColumns: ['id', 'user_id']
          },
          {
            foreignKeyName: 'workout_exercises_exercise_id_user_id_fkey'
            columns: ['exercise_id', 'user_id']
            isOneToOne: false
            referencedRelation: 'exercises'
            referencedColumns: ['id', 'user_id']
          },
        ]
      }
      workout_sets: {
        Row: {
          server_revision: number
          id: string
          is_deleted: boolean
          user_id: string
          workout_exercise_id: string
          set_number: number
          weight: number | null
          reps: number | null
          duration_seconds: number | null
          distance_metres: number | null
          is_warmup: boolean | null
          performed_at: string
          created_at: string
          updated_at: string
        }
        Insert: {
          server_revision?: number
          id?: string
          is_deleted?: boolean
          user_id?: string
          workout_exercise_id: string
          set_number: number
          weight?: number | null
          reps?: number | null
          duration_seconds?: number | null
          distance_metres?: number | null
          is_warmup?: boolean | null
          performed_at: string
          created_at?: string
          updated_at?: string
        }
        Update: {
          server_revision?: number
          id?: string
          is_deleted?: boolean
          user_id?: string
          workout_exercise_id?: string
          set_number?: number
          weight?: number | null
          reps?: number | null
          duration_seconds?: number | null
          distance_metres?: number | null
          is_warmup?: boolean | null
          performed_at?: string
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'workout_sets_workout_exercise_id_user_id_fkey'
            columns: ['workout_exercise_id', 'user_id']
            isOneToOne: false
            referencedRelation: 'workout_exercises'
            referencedColumns: ['id', 'user_id']
          },
        ]
      }
      strava_connections: {
        Row: {
          id: number
          user_id: string
          strava_athlete_id: number
          strava_athlete_name: string | null
          scope: string
          access_token: string
          refresh_token: string
          expires_at: string
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: number
          user_id?: string
          strava_athlete_id: number
          strava_athlete_name?: string | null
          scope: string
          access_token: string
          refresh_token: string
          expires_at: string
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: number
          user_id?: string
          strava_athlete_id?: number
          strava_athlete_name?: string | null
          scope?: string
          access_token?: string
          refresh_token?: string
          expires_at?: string
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      strava_activities: {
        Row: {
          id: number
          user_id: string
          strava_activity_id: number
          name: string
          sport_type: string | null
          start_date: string
          elapsed_time_seconds: number | null
          moving_time_seconds: number | null
          distance_meters: number | null
          elevation_gain_meters: number | null
          raw_payload: Json | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: number
          user_id?: string
          strava_activity_id: number
          name: string
          sport_type?: string | null
          start_date: string
          elapsed_time_seconds?: number | null
          moving_time_seconds?: number | null
          distance_meters?: number | null
          elevation_gain_meters?: number | null
          raw_payload?: Json | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: number
          user_id?: string
          strava_activity_id?: number
          name?: string
          sport_type?: string | null
          start_date?: string
          elapsed_time_seconds?: number | null
          moving_time_seconds?: number | null
          distance_meters?: number | null
          elevation_gain_meters?: number | null
          raw_payload?: Json | null
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      workout_strava_links: {
        Row: {
          id: number
          user_id: string
          workout_id: string
          strava_activity_id: number | null
          strava_upload_id: string | null
          created_at: string
        }
        Insert: {
          id?: number
          user_id?: string
          workout_id: string
          strava_activity_id?: number | null
          strava_upload_id?: string | null
          created_at?: string
        }
        Update: {
          id?: number
          user_id?: string
          workout_id?: string
          strava_activity_id?: number | null
          strava_upload_id?: string | null
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'workout_strava_links_workout_id_user_id_fkey'
            columns: ['workout_id', 'user_id']
            isOneToOne: false
            referencedRelation: 'workouts'
            referencedColumns: ['id', 'user_id']
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      pull_local_changes: {
        Args: { since_revision?: string | null }
        Returns: Json
      }
      pull_local_snapshot: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      push_local_changes: {
        Args: { changes: Json }
        Returns: Json
      }
      is_allowed_user: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DefaultSchema = Database[Extract<keyof Database, 'public'>]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
    | { schema: keyof Database },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof Database
  }
    ? keyof (Database[DefaultSchemaTableNameOrOptions['schema']]['Tables'] & Database[DefaultSchemaTableNameOrOptions['schema']]['Views'])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof Database
}
  ? (Database[DefaultSchemaTableNameOrOptions['schema']]['Tables'] & Database[DefaultSchemaTableNameOrOptions['schema']]['Views'])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
    ? (DefaultSchema['Tables'] & DefaultSchema['Views'])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema['Tables']
    | { schema: keyof Database },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof Database
  }
    ? keyof Database[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof Database
}
  ? Database[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema['Tables']
    | { schema: keyof Database },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof Database
  }
    ? keyof Database[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof Database
}
  ? Database[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never
