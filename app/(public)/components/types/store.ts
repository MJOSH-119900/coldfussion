export interface Product {
    id: string;
    created_at?: string;
    vendor_item_rank?: number;
    vendor_id: string;
    title: string;
    description: string;
    price: number;
    compare_at_price?: number;
    size_prices?: { size: string; price: number; conventional_size?: string; compare_at_price?: number }[];
    giveaway?: boolean;
    giveaway_announcement?: string;
    available_quantity?: number;
    is_available?: boolean;
    images: string[];
    category: string;
    subcategory?: string;
    brand?: string;
    tags: string[];
    likes_count: number;
    vendor_whatsapp: string;
    vendor_business_name?: string;
    location?: string;
    condition?: 'new' | 'used' | 'spare-part';
    is_custom?: boolean;
    detail_gallery_enabled?: boolean;
    is_latest?: boolean;
    is_top_selling?: boolean;
    is_featured?: boolean;
    featured_until?: string;
    related_products_mode?: 'category' | 'random' | 'manual';
    related_product_ids?: string[];
    vendor_max_product_images?: number | null;
}
export type VendorProductRequestStatus = 'pending' | 'approved' | 'rejected' | 'revoked';
export interface VendorProductRequest {
    request_id: string;
    vendor_id: string;
    main_category: string;
    subcategory: string;
    product_name: string;
    product_description: string;
    product_image?: string;
    reason: string;
    status: VendorProductRequestStatus;
    admin_comment?: string;
    reviewed_by?: string;
    created_at: string;
    reviewed_at?: string;
    published_product_id?: string;
    fulfilled_at?: string;
    vendor?: {
        vendor_id: string;
        business_name: string;
        owner_name: string;
        email: string;
        status: string;
    };
}
export interface VendorProductAccess {
    listing_mode?: 'standard' | 'custom' | 'both';
    main_category: string;
    subcategory: string;
    initial_permission_available: boolean;
    published_products: number;
    remaining_permissions: number;
    requests: VendorProductRequest[];
    approved_requests: VendorProductRequest[];
    plan_enabled?: boolean;
    max_products?: number | null;
    allowed_categories?: string[] | null;
    allowed_brands?: string[] | null;
    category_brands?: Record<string, string[]> | null;
    subscription_expires_at?: string | null;
    subscription_plan?: string | null;
    max_product_images?: number | null;
    category_product_limits?: Record<string, number>;
    category_product_usage?: Record<string, number>;
}
export interface VendorAdminProductAudit {
    id: string;
    title: string;
    category: string;
    subcategory?: string;
    permission_status: 'initial' | 'approved-request' | 'unmatched';
    permission_request_id?: string;
}
export interface VendorAdminOverview {
    vendor_id: string;
    username?: string;
    business_name: string;
    email: string;
    whatsapp_number?: string;
    status: string;
    access_days?: number;
    access_expires_at?: string;
    approved_main_category: string;
    approved_subcategory: string;
    products: VendorAdminProductAudit[];
}
export type BannerIntervalUnit = 'seconds' | 'hours' | 'days';
export interface BannerSlide {
    id: string;
    title: string;
    description: string;
    image: string;
    button_label: string;
    button_url: string;
    product_id?: string;
}
export interface BannerSettings {
    slides: BannerSlide[];
    intervalValue: number;
    intervalUnit: BannerIntervalUnit;
    featuredProductIds: string[];
}
export interface BrandSettings {
    companyName: string;
    logo: string;
    logoRotation?: number;
    logoGap?: number;
    theme?: StorefrontTheme;
}
export interface StorefrontTheme {
    preset: 'default' | 'christmas' | 'custom';
    primary: string;
    accent: string;
    decorationImage: string;
    mobileBackground: boolean;
}
export interface OwnerAbout {
    name: string;
    title: string;
    story: string;
    hobbies: string[];
    image: string;
    isDemo?: boolean;
}
export interface CustomerInquiry {
    id: string;
    whatsapp: string;
    category: 'general' | 'product' | 'delivery' | 'report_vendor' | 'report_user' | 'other';
    message: string;
    created_at: string;
    status: 'new' | 'read';
}
export interface ProductFeedback {
    id: string;
    product_id: string;
    product_title: string;
    name: string;
    rating: number;
    message: string;
    created_at: string;
    status: 'pending' | 'approved' | 'rejected';
    report_count?: number;
}
export interface CartItem extends Product {
    quantity: number;
    selected_size?: string;
    cart_key?: string;
}
export type OrderStatus = 'Pending' | 'Acknowledged' | 'Processing' | 'Completing' | 'Sold' | 'Rejected' | 'Cancelled';
export interface OrderItem {
    product_id: string;
    vendor_id: string;
    product_name: string;
    selected_size?: string;
    product_image?: string;
    unit_price: number;
    quantity: number;
    subtotal: number;
}
export interface Order {
    order_id: string;
    checkout_id?: string;
    vendor_id: string;
    vendor_name?: string;
    items: OrderItem[];
    customer_name?: string;
    customer_phone?: string;
    total: number;
    checkout_method: 'whatsapp';
    status: OrderStatus;
    created_at: string;
    whatsapp_handoff_at?: string;
    vendor_whatsapp?: string;
    receipt_confirmation_token_hash?: string;
    receipt_confirmation_expires_at?: string;
    receipt_confirmation_sent_at?: string;
    customer_received_at?: string;
    status_history: {
        status: OrderStatus;
        at: string;
        actor: string;
    }[];
}
export interface OrderReceiptConfirmation {
    order_id: string;
    items: { product_name: string; quantity: number }[];
    total: number;
    expires_at: string;
    customer_received_at?: string;
}
