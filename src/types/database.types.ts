export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      admin_permissions: {
        Row: {
          admin_id: string
          created_at: string
          granted_by: string | null
          permission_key: string
        }
        ComputedFields: never
        Insert: {
          admin_id: string
          created_at?: string
          granted_by?: string | null
          permission_key: string
        }
        Update: {
          admin_id?: string
          created_at?: string
          granted_by?: string | null
          permission_key?: string
        }
        Relationships: [
          {
            foreignKeyName: "admin_permissions_admin_id_fkey"
            columns: ["admin_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "admin_permissions_granted_by_fkey"
            columns: ["granted_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "admin_permissions_permission_key_fkey"
            columns: ["permission_key"]
            isOneToOne: false
            referencedRelation: "permissions"
            referencedColumns: ["key"]
          },
        ]
      }
      audit_log: {
        Row: {
          action: string
          actor_id: string | null
          created_at: string
          details: NonNullable<Json>
          entity: string
          entity_id: string | null
          id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          created_at?: string
          details?: NonNullable<Json>
          entity: string
          entity_id?: string | null
          id?: string
        }
        Update: {
          action?: string
          actor_id?: string | null
          created_at?: string
          details?: NonNullable<Json>
          entity?: string
          entity_id?: string | null
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "audit_log_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      auth_login_throttle: {
        Row: {
          blocked_until: string | null
          failures: number
          first_failed_at: string
          key: string
          last_failed_at: string
        }
        ComputedFields: never
        Insert: {
          blocked_until?: string | null
          failures?: number
          first_failed_at?: string
          key: string
          last_failed_at?: string
        }
        Update: {
          blocked_until?: string | null
          failures?: number
          first_failed_at?: string
          key?: string
          last_failed_at?: string
        }
        Relationships: []
      }
      categories: {
        Row: {
          attribute_schema: NonNullable<Json>
          created_at: string
          id: string
          is_active: boolean
          name: string
          parent_id: string | null
          slug: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          attribute_schema?: NonNullable<Json>
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          parent_id?: string | null
          slug: string
          updated_at?: string
        }
        Update: {
          attribute_schema?: NonNullable<Json>
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          parent_id?: string | null
          slug?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "categories_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
        ]
      }
      coupon_redemptions: {
        Row: {
          coupon_id: string
          id: string
          order_id: string
          redeemed_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          coupon_id: string
          id?: string
          order_id: string
          redeemed_at?: string
          user_id: string
        }
        Update: {
          coupon_id?: string
          id?: string
          order_id?: string
          redeemed_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "coupon_redemptions_coupon_id_fkey"
            columns: ["coupon_id"]
            isOneToOne: false
            referencedRelation: "coupons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "coupon_redemptions_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "coupon_redemptions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      coupons: {
        Row: {
          code: string
          created_at: string
          description: string | null
          discount_type: string
          discount_value: number
          ends_at: string | null
          id: string
          is_active: boolean
          max_uses: number | null
          min_subtotal_paisa: number
          starts_at: string
          updated_at: string
          used_count: number
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          description?: string | null
          discount_type: string
          discount_value: number
          ends_at?: string | null
          id?: string
          is_active?: boolean
          max_uses?: number | null
          min_subtotal_paisa?: number
          starts_at?: string
          updated_at?: string
          used_count?: number
        }
        Update: {
          code?: string
          created_at?: string
          description?: string | null
          discount_type?: string
          discount_value?: number
          ends_at?: string | null
          id?: string
          is_active?: boolean
          max_uses?: number | null
          min_subtotal_paisa?: number
          starts_at?: string
          updated_at?: string
          used_count?: number
        }
        Relationships: []
      }
      email_verification_throttle: {
        Row: {
          created_at: string
          email: string
          requested_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          requested_at: string
        }
        Update: {
          created_at?: string
          email?: string
          requested_at?: string
        }
        Relationships: []
      }
      filter_categories: {
        Row: {
          category_id: string
          filter_id: string
        }
        ComputedFields: never
        Insert: {
          category_id: string
          filter_id: string
        }
        Update: {
          category_id?: string
          filter_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "filter_categories_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "filter_categories_filter_id_fkey"
            columns: ["filter_id"]
            isOneToOne: false
            referencedRelation: "filter_definitions"
            referencedColumns: ["id"]
          },
        ]
      }
      filter_definitions: {
        Row: {
          applies_to_all: boolean
          created_at: string
          description: string | null
          display_order: number
          id: string
          is_active: boolean
          is_multiple: boolean
          key: string
          label: string
          source_key: string | null
          type: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          applies_to_all?: boolean
          created_at?: string
          description?: string | null
          display_order?: number
          id?: string
          is_active?: boolean
          is_multiple?: boolean
          key: string
          label: string
          source_key?: string | null
          type: string
          updated_at?: string
        }
        Update: {
          applies_to_all?: boolean
          created_at?: string
          description?: string | null
          display_order?: number
          id?: string
          is_active?: boolean
          is_multiple?: boolean
          key?: string
          label?: string
          source_key?: string | null
          type?: string
          updated_at?: string
        }
        Relationships: []
      }
      filter_options: {
        Row: {
          color_hex: string | null
          created_at: string
          display_order: number
          filter_id: string
          id: string
          is_active: boolean
          label: string
          value: string
        }
        ComputedFields: never
        Insert: {
          color_hex?: string | null
          created_at?: string
          display_order?: number
          filter_id: string
          id?: string
          is_active?: boolean
          label: string
          value: string
        }
        Update: {
          color_hex?: string | null
          created_at?: string
          display_order?: number
          filter_id?: string
          id?: string
          is_active?: boolean
          label?: string
          value?: string
        }
        Relationships: [
          {
            foreignKeyName: "filter_options_filter_id_fkey"
            columns: ["filter_id"]
            isOneToOne: false
            referencedRelation: "filter_definitions"
            referencedColumns: ["id"]
          },
        ]
      }
      guest_checkout_throttle: {
        Row: {
          attempted_at: string
          id: number
          key: string
        }
        ComputedFields: never
        Insert: {
          attempted_at?: string
          id?: never
          key: string
        }
        Update: {
          attempted_at?: string
          id?: never
          key?: string
        }
        Relationships: []
      }
      hero_slides: {
        Row: {
          created_at: string
          description: string | null
          display_order: number
          eyebrow: string | null
          id: string
          image: string
          image_alt: string | null
          is_active: boolean
          primary_href: string
          primary_label: string
          secondary_href: string | null
          secondary_label: string | null
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string | null
          display_order?: number
          eyebrow?: string | null
          id?: string
          image: string
          image_alt?: string | null
          is_active?: boolean
          primary_href?: string
          primary_label: string
          secondary_href?: string | null
          secondary_label?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string | null
          display_order?: number
          eyebrow?: string | null
          id?: string
          image?: string
          image_alt?: string | null
          is_active?: boolean
          primary_href?: string
          primary_label?: string
          secondary_href?: string | null
          secondary_label?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      order_items: {
        Row: {
          id: string
          order_id: string
          price_paisa: number
          product_name: string
          quantity: number
          variant_id: string
          variant_label: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          order_id: string
          price_paisa: number
          product_name: string
          quantity: number
          variant_id: string
          variant_label: string
        }
        Update: {
          id?: string
          order_id?: string
          price_paisa?: number
          product_name?: string
          quantity?: number
          variant_id?: string
          variant_label?: string
        }
        Relationships: [
          {
            foreignKeyName: "order_items_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_items_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "product_variants"
            referencedColumns: ["id"]
          },
        ]
      }
      orders: {
        Row: {
          address: string
          city: string
          coupon_code: string | null
          coupon_discount_paisa: number
          coupon_id: string | null
          created_at: string
          customer_name: string
          discount_paisa: number
          email: string | null
          id: string
          idempotency_key: string
          notes: string | null
          order_number: string
          paid_at: string | null
          payment_amount_paisa: number | null
          payment_currency: string | null
          payment_expires_at: string | null
          payment_failure_reason: string | null
          payment_method: string
          payment_reference: string | null
          payment_result_token: string | null
          payment_status: string
          phone: string
          request_fingerprint: string
          requirements: string | null
          shipping_paisa: number
          status: string
          subtotal_paisa: number
          total_paisa: number
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          address: string
          city: string
          coupon_code?: string | null
          coupon_discount_paisa?: number
          coupon_id?: string | null
          created_at?: string
          customer_name: string
          discount_paisa?: number
          email?: string | null
          id?: string
          idempotency_key: string
          notes?: string | null
          order_number: string
          paid_at?: string | null
          payment_amount_paisa?: number | null
          payment_currency?: string | null
          payment_expires_at?: string | null
          payment_failure_reason?: string | null
          payment_method?: string
          payment_reference?: string | null
          payment_result_token?: string | null
          payment_status?: string
          phone: string
          request_fingerprint: string
          requirements?: string | null
          shipping_paisa: number
          status?: string
          subtotal_paisa: number
          total_paisa: number
          user_id?: string | null
        }
        Update: {
          address?: string
          city?: string
          coupon_code?: string | null
          coupon_discount_paisa?: number
          coupon_id?: string | null
          created_at?: string
          customer_name?: string
          discount_paisa?: number
          email?: string | null
          id?: string
          idempotency_key?: string
          notes?: string | null
          order_number?: string
          paid_at?: string | null
          payment_amount_paisa?: number | null
          payment_currency?: string | null
          payment_expires_at?: string | null
          payment_failure_reason?: string | null
          payment_method?: string
          payment_reference?: string | null
          payment_result_token?: string | null
          payment_status?: string
          phone?: string
          request_fingerprint?: string
          requirements?: string | null
          shipping_paisa?: number
          status?: string
          subtotal_paisa?: number
          total_paisa?: number
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "orders_coupon_id_fkey"
            columns: ["coupon_id"]
            isOneToOne: false
            referencedRelation: "coupons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      password_reset_throttle: {
        Row: {
          created_at: string
          email: string
          requested_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          requested_at: string
        }
        Update: {
          created_at?: string
          email?: string
          requested_at?: string
        }
        Relationships: []
      }
      payment_events: {
        Row: {
          amount_paisa: number | null
          currency: string | null
          event_token: string
          event_type: string
          id: string
          order_id: string | null
          outcome: string
          processed_at: string
          provider: string
          provider_reference: string | null
          received_at: string
          state: string | null
        }
        ComputedFields: never
        Insert: {
          amount_paisa?: number | null
          currency?: string | null
          event_token: string
          event_type: string
          id?: string
          order_id?: string | null
          outcome: string
          processed_at?: string
          provider?: string
          provider_reference?: string | null
          received_at?: string
          state?: string | null
        }
        Update: {
          amount_paisa?: number | null
          currency?: string | null
          event_token?: string
          event_type?: string
          id?: string
          order_id?: string | null
          outcome?: string
          processed_at?: string
          provider?: string
          provider_reference?: string | null
          received_at?: string
          state?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "payment_events_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_provider_settings: {
        Row: {
          enabled: boolean
          provider: string
          sandbox: boolean
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          enabled?: boolean
          provider: string
          sandbox?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          enabled?: boolean
          provider?: string
          sandbox?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "payment_provider_settings_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      permissions: {
        Row: {
          category: string
          created_at: string
          description: string | null
          is_active: boolean
          key: string
          label: string
        }
        ComputedFields: never
        Insert: {
          category?: string
          created_at?: string
          description?: string | null
          is_active?: boolean
          key: string
          label: string
        }
        Update: {
          category?: string
          created_at?: string
          description?: string | null
          is_active?: boolean
          key?: string
          label?: string
        }
        Relationships: []
      }
      product_images: {
        Row: {
          alt_text: string | null
          id: string
          product_id: string
          sort_order: number
          url: string
        }
        ComputedFields: never
        Insert: {
          alt_text?: string | null
          id?: string
          product_id: string
          sort_order?: number
          url: string
        }
        Update: {
          alt_text?: string | null
          id?: string
          product_id?: string
          sort_order?: number
          url?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_images_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      product_variants: {
        Row: {
          attributes: NonNullable<Json>
          created_at: string
          id: string
          is_active: boolean
          price_paisa: number
          product_id: string
          reorder_level: number
          sale_price_paisa: number | null
          sku: string
          stock: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          attributes?: NonNullable<Json>
          created_at?: string
          id?: string
          is_active?: boolean
          price_paisa: number
          product_id: string
          reorder_level?: number
          sale_price_paisa?: number | null
          sku: string
          stock?: number
          updated_at?: string
        }
        Update: {
          attributes?: NonNullable<Json>
          created_at?: string
          id?: string
          is_active?: boolean
          price_paisa?: number
          product_id?: string
          reorder_level?: number
          sale_price_paisa?: number | null
          sku?: string
          stock?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_variants_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      products: {
        Row: {
          brand: string | null
          category_id: string
          created_at: string
          description: string | null
          id: string
          is_active: boolean
          is_featured: boolean
          name: string
          slug: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          brand?: string | null
          category_id: string
          created_at?: string
          description?: string | null
          id?: string
          is_active?: boolean
          is_featured?: boolean
          name: string
          slug: string
          updated_at?: string
        }
        Update: {
          brand?: string | null
          category_id?: string
          created_at?: string
          description?: string | null
          id?: string
          is_active?: boolean
          is_featured?: boolean
          name?: string
          slug?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "products_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          created_at: string
          full_name: string | null
          id: string
          is_active: boolean
          phone: string | null
          role: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          full_name?: string | null
          id: string
          is_active?: boolean
          phone?: string | null
          role?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          full_name?: string | null
          id?: string
          is_active?: boolean
          phone?: string | null
          role?: string
          updated_at?: string
        }
        Relationships: []
      }
      reviews: {
        Row: {
          author_label: string
          body: string
          created_at: string
          id: string
          is_verified_purchase: boolean
          order_item_id: string | null
          product_id: string
          rating: number
          status: string
          title: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          author_label: string
          body: string
          created_at?: string
          id?: string
          is_verified_purchase?: boolean
          order_item_id?: string | null
          product_id: string
          rating: number
          status?: string
          title: string
          updated_at?: string
          user_id: string
        }
        Update: {
          author_label?: string
          body?: string
          created_at?: string
          id?: string
          is_verified_purchase?: boolean
          order_item_id?: string | null
          product_id?: string
          rating?: number
          status?: string
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "reviews_order_item_id_fkey"
            columns: ["order_item_id"]
            isOneToOne: false
            referencedRelation: "order_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reviews_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reviews_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      role_permissions: {
        Row: {
          permission_key: string
          role: string
        }
        ComputedFields: never
        Insert: {
          permission_key: string
          role: string
        }
        Update: {
          permission_key?: string
          role?: string
        }
        Relationships: [
          {
            foreignKeyName: "role_permissions_permission_key_fkey"
            columns: ["permission_key"]
            isOneToOne: false
            referencedRelation: "permissions"
            referencedColumns: ["key"]
          },
        ]
      }
      saved_addresses: {
        Row: {
          address: string
          city: string
          created_at: string
          full_name: string
          id: string
          is_default: boolean
          label: string
          phone: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          address: string
          city: string
          created_at?: string
          full_name: string
          id?: string
          is_default?: boolean
          label: string
          phone: string
          updated_at?: string
          user_id?: string
        }
        Update: {
          address?: string
          city?: string
          created_at?: string
          full_name?: string
          id?: string
          is_default?: boolean
          label?: string
          phone?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "saved_addresses_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      site_settings: {
        Row: {
          key: string
          updated_at: string
          updated_by: string | null
          value: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          key: string
          updated_at?: string
          updated_by?: string | null
          value: NonNullable<Json>
        }
        Update: {
          key?: string
          updated_at?: string
          updated_by?: string | null
          value?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "site_settings_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      sort_options: {
        Row: {
          display_order: number
          is_active: boolean
          key: string
          label: string
        }
        ComputedFields: never
        Insert: {
          display_order?: number
          is_active?: boolean
          key: string
          label: string
        }
        Update: {
          display_order?: number
          is_active?: boolean
          key?: string
          label?: string
        }
        Relationships: []
      }
      stock_movements: {
        Row: {
          change: number
          created_at: string
          created_by: string | null
          id: string
          note: string | null
          order_id: string | null
          reason: string
          supplier_id: string | null
          variant_id: string
        }
        ComputedFields: never
        Insert: {
          change: number
          created_at?: string
          created_by?: string | null
          id?: string
          note?: string | null
          order_id?: string | null
          reason: string
          supplier_id?: string | null
          variant_id: string
        }
        Update: {
          change?: number
          created_at?: string
          created_by?: string | null
          id?: string
          note?: string | null
          order_id?: string | null
          reason?: string
          supplier_id?: string | null
          variant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "stock_movements_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_movements_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_movements_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_movements_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "product_variants"
            referencedColumns: ["id"]
          },
        ]
      }
      suppliers: {
        Row: {
          address: string | null
          created_at: string
          id: string
          is_active: boolean
          name: string
          phone: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          phone?: string | null
          updated_at?: string
        }
        Update: {
          address?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          phone?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      wishlist_items: {
        Row: {
          created_at: string
          id: string
          product_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          product_id: string
          user_id?: string
        }
        Update: {
          created_at?: string
          id?: string
          product_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "wishlist_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wishlist_items_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      abandon_online_order: {
        Args: { p_access_token: string; p_order_id: string }
        Returns: boolean
      }
      adjust_stock: {
        Args: {
          p_change: number
          p_note?: string
          p_reason: string
          p_supplier_id?: string
          p_variant_id: string
        }
        Returns: {
          change: number
          created_at: string
          created_by: string | null
          id: string
          note: string | null
          order_id: string | null
          reason: string
          supplier_id: string | null
          variant_id: string
        }
        SetofOptions: {
          from: "*"
          to: "stock_movements"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      can_place_guest_order: {
        Args: { p_client_hash: string; p_phone: string }
        Returns: boolean
      }
      can_request_email_verification: {
        Args: { p_email: string }
        Returns: boolean
      }
      can_request_password_reset: {
        Args: { p_email: string }
        Returns: boolean
      }
      check_login_allowed: {
        Args: { p_email: string; p_ip_hash: string }
        Returns: boolean
      }
      claim_admin_account: {
        Args: {
          p_full_name: string
          p_permissions?: string[]
          p_phone?: string
          p_role?: string
          p_user_id: string
        }
        Returns: Json
      }
      delete_admin_account: { Args: { p_admin_id: string }; Returns: Json }
      delete_category: { Args: { p_category_id: string }; Returns: Json }
      delete_product: { Args: { p_product_id: string }; Returns: Json }
      expire_online_orders: { Args: Record<PropertyKey, never>; Returns: Json }
      get_admin_account: { Args: { p_admin_id: string }; Returns: Json }
      get_enabled_payment_providers: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      get_my_admin_access: { Args: Record<PropertyKey, never>; Returns: Json }
      get_order: { Args: { p_order_id: string }; Returns: Json }
      get_order_internal: { Args: { p_order_id: string }; Returns: Json }
      get_payment_result: { Args: { p_access_token: string }; Returns: Json }
      get_reports_data: { Args: { p_days?: number }; Returns: Json }
      get_reports_data_internal: { Args: { p_days?: number }; Returns: Json }
      list_admin_accounts: {
        Args: { p_role?: string; p_search?: string; p_status?: string }
        Returns: Json
      }
      list_admin_permissions: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      list_orders: {
        Args: {
          p_page?: number
          p_page_size?: number
          p_search?: string
          p_status?: string
        }
        Returns: Json
      }
      list_orders_internal: {
        Args: {
          p_page?: number
          p_page_size?: number
          p_search?: string
          p_status?: string
        }
        Returns: Json
      }
      list_payment_transactions: {
        Args: {
          p_outcome?: string
          p_page?: number
          p_page_size?: number
          p_provider?: string
          p_search?: string
        }
        Returns: Json
      }
      place_online_order: {
        Args: {
          p_address: string
          p_city: string
          p_customer_name: string
          p_email?: string
          p_idempotency_key: string
          p_items: Json
          p_method: string
          p_notes?: string
          p_phone: string
          p_requirements?: string
        }
        Returns: Json
      }
      place_order: {
        Args: {
          p_address: string
          p_city: string
          p_customer_name: string
          p_email?: string
          p_idempotency_key: string
          p_items: Json
          p_notes?: string
          p_phone: string
          p_requirements?: string
        }
        Returns: Json
      }
      record_login_attempt: {
        Args: { p_email: string; p_ip_hash: string; p_success: boolean }
        Returns: undefined
      }
      record_payment_event: {
        Args: {
          p_amount_paisa?: number
          p_currency?: string
          p_event_token: string
          p_event_type: string
          p_order_number: string
          p_provider: string
          p_provider_reference?: string
          p_state?: string
        }
        Returns: Json
      }
      set_admin_active: {
        Args: { p_admin_id: string; p_is_active: boolean }
        Returns: Json
      }
      set_default_address: {
        Args: { p_address_id: string }
        Returns: undefined
      }
      set_payment_provider_settings: {
        Args: { p_enabled: boolean; p_provider: string; p_sandbox: boolean }
        Returns: Json
      }
      set_review_status: {
        Args: { p_review_id: string; p_status: string }
        Returns: undefined
      }
      set_review_status_internal: {
        Args: { p_review_id: string; p_status: string }
        Returns: undefined
      }
      submit_review: {
        Args: {
          p_body: string
          p_product_id: string
          p_rating: number
          p_title: string
        }
        Returns: Json
      }
      transition_order_status: {
        Args: { p_order_id: string; p_target_status: string }
        Returns: Json
      }
      transition_order_status_internal: {
        Args: { p_order_id: string; p_target_status: string }
        Returns: Json
      }
      update_admin_account: {
        Args: {
          p_admin_id: string
          p_full_name: string
          p_is_active?: boolean
          p_permissions?: string[]
          p_phone?: string
          p_role?: string
        }
        Returns: Json
      }
      validate_coupon: { Args: { p_code: string }; Returns: Json }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
