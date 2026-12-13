<?php
declare(strict_types=1);

namespace KrrGlobalWp;

if (!defined('ABSPATH')) {
    exit;
}

final class Installer
{
    public static function activate(): void
    {
        $errors = krr_global_check_environment();
        if (!empty($errors)) {
            wp_die(
                esc_html(implode(' ', $errors)),
                'KRR GLOBAL Activation Error',
                ['back_link' => true]
            );
        }

        self::register_roles();
        self::run_migrations();
        self::ensure_private_storage();
        self::seed_defaults_if_empty();

        if (get_option('krr_global_data_mode', '') === '') {
            add_option('krr_global_data_mode', 'wordpress_native');
        }
        if (get_option('krr_global_default_lang', '') === '') {
            add_option('krr_global_default_lang', 'en');
        }
        if (get_option('krr_global_enabled_modules', '') === '') {
            add_option('krr_global_enabled_modules', [
                'admissions' => true,
                'fees' => true,
                'academics' => true,
                'report_cards' => true,
                'attendance' => true,
                'announcements' => true,
                'virtual_campus' => true,
            ]);
        }

        Content::register_post_types_and_rewrites();
        flush_rewrite_rules();

        if (!wp_next_scheduled('krr_global_hourly_reminders')) {
            wp_schedule_event(time() + 300, 'hourly', 'krr_global_hourly_reminders');
        }
    }

    public static function deactivate(): void
    {
        // Never drop tables or delete records on deactivation.
        wp_clear_scheduled_hook('krr_global_hourly_reminders');
        flush_rewrite_rules();
    }

    public static function maybe_upgrade(): void
    {
        $installed = (string) get_option('krr_global_db_version', '000');
        if (version_compare($installed, KRR_GLOBAL_DB_VERSION, '<')) {
            self::register_roles();
            self::run_migrations();
            self::ensure_private_storage();
            self::seed_defaults_if_empty();
        }
    }

    public static function get_default_platform_settings(): array
    {
        return [
            'platform_name' => 'KRR GLOBAL',
            'platform_tagline_en' => 'Simplifying Education Administration. Connecting Schools, Parents and Students.',
            'platform_tagline_fr' => 'Simplifier l’administration scolaire. Connecter écoles, parents et élèves.',
            'company_legal_name' => 'KRR GLOBAL Education Systems',
            'support_email' => 'support@krrglobal.com',
            'support_phone' => '+237 600 000 000',
            'company_address' => 'Douala, Cameroon',
            'mtn_momo_number' => '+237 670 000 100',
            'mtn_momo_account_name' => 'KRR GLOBAL SaaS Subscriptions',
            'orange_money_number' => '+237 690 000 200',
            'orange_money_account_name' => 'KRR GLOBAL SaaS Subscriptions',
            'hero_headline_en' => 'Clear Admissions, Honest Fee Records & Bilingual School Administration',
            'hero_headline_fr' => 'Inscriptions Claires, Suivi Fiable des Frais et Gestion Scolaire Bilingue',
            'hero_subheadline_en' => 'Built for nursery, primary, secondary, and technical schools: parents apply online, bursars verify MTN MoMo and Orange Money transfers before updating any ledger balance, and families download QR-verified A4 PDF receipts from home.',
            'hero_subheadline_fr' => 'Conçu pour les écoles maternelles, primaires, secondaires et techniques : les parents inscrivent leurs enfants en ligne, l’économat vérifie chaque transfert MTN MoMo ou Orange Money avant toute validation et les familles téléchargent leur reçu PDF officiel à distance.',
            'overview_title_en' => 'Practical Software for School Proprietors, Principals, Bursars & Parents',
            'overview_title_fr' => 'Un Outil Pratique pour Fondateurs, Chefs d’Établissement, Économes et Parents',
            'overview_body_en' => 'Across Cameroon and Central Africa, school offices spend September and January sorting paper admission files, handwritten receipt books, and disputed Mobile Money transfers. KRR GLOBAL replaces stacked spreadsheets and carbon-copy pads with separate, audit-logged workspaces for each school so admissions officers, teachers, bursars, parents, and students work from one verified record.',
            'overview_body_fr' => 'Chaque rentrée, les secrétariats et économats passent des semaines à trier des dossiers papier, des carnets à souche et des confirmations Mobile Money contestées. KRR GLOBAL remplace les cahiers dispersés par un espace isolé et audité par établissement où direction, enseignants, économat, parents et élèves consultent des données concordantes.',
            'about_content_en' => "KRR GLOBAL was designed directly around the daily realities of Anglophone and Francophone schools in Cameroon and neighboring countries. During peak back-to-school weeks, parents queue outside bursary windows just to confirm whether a bank slip or Mobile Money transfer arrived, while principals struggle to reconcile handwritten class lists with actual paid enrollment.\n\nOur platform gives each accredited school its own isolated tenant portal. Proprietors and principals configure exact academic levels—from Nursery and Primary through GCE O/L & A/L, BEPC, Probatoire, Baccalauréat, and technical CAP trades—alongside class-specific tuition schedules and 3-tranche installment plans.\n\nFinancial integrity is built into every workflow: no student balance or school subscription changes until a human bursar or Super Administrator inspects the Mobile Money transaction ID and proof screenshot, after which an immutable ledger entry and QR-verifiable A4 receipt or report card are generated.",
            'about_content_fr' => "KRR GLOBAL a été conçu à partir des réalités quotidiennes des établissements anglophones, francophones et bilingues. À chaque rentrée, les parents attendent devant l’économat pour faire pointer un bordereau ou un transfert Mobile Money pendant que la direction peine à rapprocher les effectifs en classe et la trésorerie.\n\nLa plateforme attribue à chaque école un espace cloisonné. La direction paramètre ses niveaux exacts — du maternel et primaire jusqu’au GCE O/L & A/L, BEPC, Probatoire, Baccalauréat et spécialités techniques CAP — ainsi que les grilles tarifaires et échéanciers par tranches.",
            'privacy_policy_en' => "1. Purpose of Collection: KRR GLOBAL collects only the personal, academic, and payment verification records required to run authorized school admissions, student evaluations, tuition billing, and official document verification.\n\n2. Tenant Isolation & Private File Vault: Student birth certificates, prior report cards, digital administrator signatures, and Mobile Money proof screenshots are stored in private protected directories outside public web URLs. Files are served exclusively through authenticated permission checks scoped to the owning school or parent.\n\n3. Public Verification Boundaries: Public receipt and report card verification lookups expose only the minimum confirmation fields needed to prove authenticity.\n\n4. Data Custody: KRR GLOBAL never sells student, parent, or staff records.",
            'privacy_policy_fr' => "1. Finalité : KRR GLOBAL recueille uniquement les données nécessaires aux inscriptions scolaires, au suivi académique et à l’authentification des reçus.\n\n2. Stockage privé : Les pièces justificatives sont stockées hors accès public direct.\n\n3. Confidentialité : Aucune donnée n’est vendue à des tiers.",
            'terms_content_en' => "1. Institutional Subscriptions: School workspaces are provisioned per institution under the limits of the chosen plan. Accounts move to ACTIVE status only after payment proof verification by an authorized Platform Super Administrator.\n\n2. Accountability: All receipt confirmations, reversals, and report card publications are audit-logged with actor IDs and timestamps.\n\n3. Parent Responsibility: Parents verify official school Mobile Money numbers directly on their portal before sending transfers.",
            'terms_content_fr' => "1. Abonnements : Chaque école est activée selon son forfait après vérification du paiement.\n\n2. Traçabilité : Chaque validation financière ou publication de bulletin est enregistrée dans le journal d’audit.",
            'payment_policy_en' => "1. Manual Verification Standard: All school subscription payments and student tuition remittances via MTN Mobile Money or Orange Money require both an operator transaction reference ID and an uploaded confirmation screenshot or statement slip.\n\n2. Pending vs. Confirmed Balances: Pending proof submissions never reduce a student balance or extend a school subscription. Only explicit confirmation by an authorized Bursar or Platform Super Administrator updates financial totals and issues an official receipt.",
            'payment_policy_fr' => "1. Validation manuelle : Tout règlement MTN Mobile Money ou Orange Money requiert une référence opérateur et un justificatif.\n\n2. Soldes : Une preuve en attente ne modifie jamais le solde tant qu’elle n’est pas confirmée par l’économat.",
            'seo_title' => 'KRR GLOBAL – Bilingual School Admissions, Tuition Verification & Academic Portal',
            'seo_meta_description' => 'Manage online school registration, GCE & BEPC/BAC grading, installment schedules, manual MTN MoMo & Orange Money verification, and QR-verified official PDF receipts.',
            'adsense_enabled' => 0,
            'adsense_publisher_id' => '',
            'faqs' => [
                [
                    'q_en' => 'How long does school activation take after Mobile Money payment?',
                    'q_fr' => 'Combien de temps prend l’activation après le paiement Mobile Money ?',
                    'a_en' => 'Once your school submits its MTN MoMo or Orange Money transaction reference ID and proof, a Platform Super Administrator compares the transfer against the receiving wallet statement and activates your school workspace promptly.',
                    'a_fr' => 'Dès le dépôt de votre référence et preuve MTN MoMo ou Orange Money, un Super Administrateur vérifie l’encaissement réel et active votre espace établissement.',
                ],
                [
                    'q_en' => 'Can parents pay school fees in tranches or installments?',
                    'q_fr' => 'Les parents peuvent-ils régler les frais de scolarité par tranches ?',
                    'a_en' => 'Yes. Each school sets its own installment schedule per academic year with automated due reminders and clear remaining balance tracking.',
                    'a_fr' => 'Oui. Chaque école définit ses propres tranches avec rappels automatisés et calcul clair du solde restant.',
                ],
                [
                    'q_en' => 'Why does the bursar verify Mobile Money proofs manually instead of crediting immediately?',
                    'q_fr' => 'Pourquoi l’économe vérifie-t-il manuellement les captures Mobile Money ?',
                    'a_en' => 'Manual confirmation stops edited SMS screenshots and wrong-number transfers from creating fake receipts. Pending proofs stay marked PENDING until confirmed.',
                    'a_fr' => 'Le contrôle manuel empêche les fausses captures SMS de générer un reçu valable avant vérification effective de l’encaissement.',
                ],
                [
                    'q_en' => 'How does the system handle both Anglophone and Francophone classes?',
                    'q_fr' => 'Comment le système gère-t-il les sections anglophone et francophone ?',
                    'a_en' => 'Schools can run General and Technical streams side by side: Nursery through GCE O/L & A/L or Technical Years 1–7, alongside Maternelle, SIL–CM2, 6ème–Terminale, CAP, Probatoire, and Baccalauréat.',
                    'a_fr' => 'Un même établissement gère enseignement général et technique, du maternel au GCE A/L, CAP, Probatoire et Baccalauréat.',
                ],
                [
                    'q_en' => 'Is student and financial data separated between schools?',
                    'q_fr' => 'Les données sont-elles strictement isolées entre les écoles ?',
                    'a_en' => 'Strictly. Every database query, private document upload, receipt ledger, and staff login is scoped to its school tenant with immutable audit logging.',
                    'a_fr' => 'Absolument. Chaque requête, pièce jointe, journal financier et session est cloisonné par établissement.',
                ],
                [
                    'q_en' => 'How can anyone verify if a receipt or report card is genuine?',
                    'q_fr' => 'Comment vérifier l’authenticité d’un reçu ou d’un bulletin ?',
                    'a_en' => 'Every confirmed receipt (KRRV-...) and published report card (KRR-RC-...) carries a unique verification code checked publicly on the Verify page.',
                    'a_fr' => 'Chaque reçu confirmé (KRRV-...) et bulletin officiel (KRR-RC-...) dispose d’un code vérifiable sur la page publique de vérification.',
                ],
            ],
        ];
    }

    public static function get_platform_settings(): array
    {
        $defaults = self::get_default_platform_settings();
        $saved = get_option('krr_global_platform_settings', []);
        if (!is_array($saved)) {
            $saved = [];
        }
        return array_merge($defaults, $saved);
    }

    public static function register_roles(): void
    {
        $roles = [
            'krr_platform_super_admin' => ['Platform Super Admin (KRR GLOBAL)', ['read' => true, 'krr_manage_platform' => true, 'krr_manage_school' => true, 'krr_verify_payments' => true, 'krr_enter_marks' => true]],
            'krr_school_admin' => ['School Administrator (KRR GLOBAL)', ['read' => true, 'krr_manage_school' => true, 'krr_verify_payments' => true, 'krr_enter_marks' => true]],
            'krr_bursar' => ['School Bursar / Accountant', ['read' => true, 'krr_verify_payments' => true]],
            'krr_teacher' => ['Teacher (KRR GLOBAL)', ['read' => true, 'krr_enter_marks' => true]],
            'krr_student' => ['Student (KRR GLOBAL)', ['read' => true, 'krr_view_student_portal' => true]],
            'krr_parent' => ['Parent / Guardian (KRR GLOBAL)', ['read' => true, 'krr_view_parent_portal' => true]],
        ];

        foreach ($roles as $roleSlug => [$displayName, $caps]) {
            if (!get_role($roleSlug)) {
                add_role($roleSlug, $displayName, $caps);
            } else {
                $roleObj = get_role($roleSlug);
                if ($roleObj) {
                    foreach ($caps as $cap => $grant) {
                        if ($grant && !$roleObj->has_cap($cap)) {
                            $roleObj->add_cap($cap);
                        }
                    }
                }
            }
        }

        $adminRole = get_role('administrator');
        if ($adminRole) {
            foreach (['krr_manage_platform', 'krr_manage_school', 'krr_verify_payments', 'krr_enter_marks'] as $cap) {
                if (!$adminRole->has_cap($cap)) {
                    $adminRole->add_cap($cap);
                }
            }
        }
    }

    public static function ensure_private_storage(): string
    {
        $uploadDir = wp_upload_dir();
        $base = trailingslashit($uploadDir['basedir']) . 'krr-private';
        $subdirs = ['proofs', 'receipts', 'documents', 'branding', 'signatures', 'saas_proofs', 'exports'];

        if (!is_dir($base)) {
            wp_mkdir_p($base);
        }
        foreach ($subdirs as $sub) {
            $path = $base . '/' . $sub;
            if (!is_dir($path)) {
                wp_mkdir_p($path);
            }
        }

        $htaccess = $base . '/.htaccess';
        if (!is_file($htaccess)) {
            // phpcs:ignore WordPress.WP.AlternativeFunctions.file_system_operations_file_put_contents
            file_put_contents(
                $htaccess,
                "Options -Indexes\n<IfModule mod_authz_core.c>\n  Require all denied\n</IfModule>\n<IfModule !mod_authz_core.c>\n  Deny from all\n</IfModule>\n"
            );
        }

        $indexPhp = $base . '/index.php';
        if (!is_file($indexPhp)) {
            // phpcs:ignore WordPress.WP.AlternativeFunctions.file_system_operations_file_put_contents
            file_put_contents($indexPhp, "<?php http_response_code(403); exit;\n");
        }

        $webConfig = $base . '/web.config';
        if (!is_file($webConfig)) {
            // phpcs:ignore WordPress.WP.AlternativeFunctions.file_system_operations_file_put_contents
            file_put_contents(
                $webConfig,
                "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<configuration><system.webServer><authorization><deny users=\"*\" /></authorization></system.webServer></configuration>\n"
            );
        }

        return $base;
    }

    public static function run_migrations(): void
    {
        global $wpdb;
        require_once ABSPATH . 'wp-admin/includes/upgrade.php';

        $charset = $wpdb->get_charset_collate();
        $p = $wpdb->prefix;

        $migrationsTable = "{$p}krr_schema_migrations";
        dbDelta("CREATE TABLE {$migrationsTable} (
            version VARCHAR(64) NOT NULL,
            applied_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (version)
        ) {$charset};");

        $appliedRows = $wpdb->get_col("SELECT version FROM {$migrationsTable}") ?: [];
        $applied = array_flip($appliedRows);

        $migrations = [
            '001_core_tenants_users' => static function () use ($p, $charset): void {
                dbDelta("CREATE TABLE {$p}krr_schools (
                    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
                    slug VARCHAR(120) NOT NULL,
                    name VARCHAR(255) NOT NULL,
                    short_name VARCHAR(80) NOT NULL DEFAULT '',
                    school_type VARCHAR(80) NOT NULL DEFAULT 'Bilingual Secondary',
                    country VARCHAR(100) NOT NULL DEFAULT 'Cameroon',
                    city VARCHAR(120) NOT NULL DEFAULT '',
                    currency VARCHAR(12) NOT NULL DEFAULT 'XAF',
                    address VARCHAR(255) NOT NULL DEFAULT '',
                    phone VARCHAR(60) NOT NULL DEFAULT '',
                    email VARCHAR(160) NOT NULL DEFAULT '',
                    website VARCHAR(255) NOT NULL DEFAULT '',
                    registration_number VARCHAR(120) NOT NULL DEFAULT '',
                    slogan VARCHAR(255) NOT NULL DEFAULT '',
                    logo_attachment_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
                    signature_attachment_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
                    education_systems_json LONGTEXT NULL,
                    subscription_status VARCHAR(40) NOT NULL DEFAULT 'ACTIVE',
                    subscription_plan_code VARCHAR(64) NOT NULL DEFAULT 'STARTER',
                    subscription_ends_at DATETIME NULL,
                    is_active TINYINT(1) NOT NULL DEFAULT 1,
                    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    PRIMARY KEY (id),
                    UNIQUE KEY uniq_slug (slug),
                    KEY idx_active (is_active)
                ) {$charset};");

                dbDelta("CREATE TABLE {$p}krr_school_memberships (
                    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
                    school_id BIGINT UNSIGNED NOT NULL,
                    wp_user_id BIGINT UNSIGNED NOT NULL,
                    school_role VARCHAR(48) NOT NULL,
                    teacher_code VARCHAR(64) NOT NULL DEFAULT '',
                    legacy_password_hash VARCHAR(255) NOT NULL DEFAULT '',
                    is_active TINYINT(1) NOT NULL DEFAULT 1,
                    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    PRIMARY KEY (id),
                    UNIQUE KEY uniq_school_user (school_id, wp_user_id),
                    KEY idx_user (wp_user_id)
                ) {$charset};");
            },

            '002_academics_systems_trades' => static function () use ($p, $charset): void {
                dbDelta("CREATE TABLE {$p}krr_academic_years (
                    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
                    school_id BIGINT UNSIGNED NOT NULL,
                    name VARCHAR(64) NOT NULL,
                    is_current TINYINT(1) NOT NULL DEFAULT 0,
                    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    PRIMARY KEY (id),
                    KEY idx_school_year (school_id, is_current)
                ) {$charset};");

                dbDelta("CREATE TABLE {$p}krr_classes (
                    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
                    school_id BIGINT UNSIGNED NOT NULL,
                    academic_year_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
                    name VARCHAR(120) NOT NULL,
                    education_system VARCHAR(32) NOT NULL DEFAULT 'ANGLOPHONE',
                    pathway_type VARCHAR(32) NOT NULL DEFAULT 'GENERAL',
                    stream_or_trade VARCHAR(120) NOT NULL DEFAULT '',
                    level_order INT NOT NULL DEFAULT 1,
                    is_active TINYINT(1) NOT NULL DEFAULT 1,
                    PRIMARY KEY (id),
                    KEY idx_school_class (school_id, is_active)
                ) {$charset};");

                dbDelta("CREATE TABLE {$p}krr_subjects (
                    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
                    school_id BIGINT UNSIGNED NOT NULL,
                    class_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
                    code VARCHAR(40) NOT NULL DEFAULT '',
                    name_en VARCHAR(160) NOT NULL,
                    name_fr VARCHAR(160) NOT NULL DEFAULT '',
                    coefficient DECIMAL(6,2) NOT NULL DEFAULT 1.00,
                    is_compulsory TINYINT(1) NOT NULL DEFAULT 1,
                    has_practical TINYINT(1) NOT NULL DEFAULT 0,
                    teacher_user_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
                    PRIMARY KEY (id),
                    KEY idx_school_subject (school_id, class_id)
                ) {$charset};");
            },

            '003_admissions_students_parents' => static function () use ($p, $charset): void {
                dbDelta("CREATE TABLE {$p}krr_parents (
                    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
                    school_id BIGINT UNSIGNED NOT NULL,
                    wp_user_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
                    full_name VARCHAR(180) NOT NULL,
                    email VARCHAR(160) NOT NULL,
                    phone VARCHAR(60) NOT NULL DEFAULT '',
                    whatsapp_number VARCHAR(60) NOT NULL DEFAULT '',
                    address VARCHAR(255) NOT NULL DEFAULT '',
                    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    PRIMARY KEY (id),
                    KEY idx_school_parent (school_id, email)
                ) {$charset};");

                dbDelta("CREATE TABLE {$p}krr_admissions (
                    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
                    school_id BIGINT UNSIGNED NOT NULL,
                    application_ref VARCHAR(64) NOT NULL,
                    student_name VARCHAR(180) NOT NULL,
                    dob DATE NULL,
                    gender VARCHAR(24) NOT NULL DEFAULT '',
                    previous_school VARCHAR(180) NOT NULL DEFAULT '',
                    education_system VARCHAR(32) NOT NULL DEFAULT 'ANGLOPHONE',
                    pathway_type VARCHAR(32) NOT NULL DEFAULT 'GENERAL',
                    class_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
                    trade_or_stream VARCHAR(120) NOT NULL DEFAULT '',
                    parent_name VARCHAR(180) NOT NULL,
                    parent_email VARCHAR(160) NOT NULL,
                    parent_phone VARCHAR(60) NOT NULL,
                    document_path VARCHAR(255) NOT NULL DEFAULT '',
                    status VARCHAR(32) NOT NULL DEFAULT 'PENDING_REVIEW',
                    decision_note TEXT NULL,
                    reviewed_by BIGINT UNSIGNED NOT NULL DEFAULT 0,
                    reviewed_at DATETIME NULL,
                    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    PRIMARY KEY (id),
                    UNIQUE KEY uniq_app_ref (application_ref),
                    KEY idx_school_adm (school_id, status)
                ) {$charset};");

                dbDelta("CREATE TABLE {$p}krr_students (
                    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
                    school_id BIGINT UNSIGNED NOT NULL,
                    wp_user_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
                    parent_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
                    admission_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
                    student_reg_no VARCHAR(64) NOT NULL,
                    full_name VARCHAR(180) NOT NULL,
                    dob DATE NULL,
                    gender VARCHAR(24) NOT NULL DEFAULT '',
                    class_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
                    education_system VARCHAR(32) NOT NULL DEFAULT 'ANGLOPHONE',
                    pathway_type VARCHAR(32) NOT NULL DEFAULT 'GENERAL',
                    trade_or_stream VARCHAR(120) NOT NULL DEFAULT '',
                    status VARCHAR(24) NOT NULL DEFAULT 'ACTIVE',
                    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    PRIMARY KEY (id),
                    UNIQUE KEY uniq_school_reg (school_id, student_reg_no),
                    KEY idx_school_student (school_id, class_id, status)
                ) {$charset};");
            },

            '004_fees_momo_ledger_receipts' => static function () use ($p, $charset): void {
                dbDelta("CREATE TABLE {$p}krr_school_payment_accounts (
                    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
                    school_id BIGINT UNSIGNED NOT NULL,
                    method VARCHAR(32) NOT NULL,
                    account_name VARCHAR(180) NOT NULL,
                    phone_number VARCHAR(64) NOT NULL,
                    instructions TEXT NULL,
                    is_active TINYINT(1) NOT NULL DEFAULT 1,
                    PRIMARY KEY (id),
                    UNIQUE KEY uniq_school_method (school_id, method)
                ) {$charset};");

                dbDelta("CREATE TABLE {$p}krr_fee_structures (
                    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
                    school_id BIGINT UNSIGNED NOT NULL,
                    class_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
                    academic_year_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
                    category VARCHAR(64) NOT NULL DEFAULT 'TUITION',
                    title VARCHAR(180) NOT NULL,
                    amount DECIMAL(14,2) NOT NULL DEFAULT 0.00,
                    currency VARCHAR(12) NOT NULL DEFAULT 'XAF',
                    due_date DATE NULL,
                    allow_installments TINYINT(1) NOT NULL DEFAULT 1,
                    PRIMARY KEY (id),
                    KEY idx_school_fee (school_id, class_id)
                ) {$charset};");

                dbDelta("CREATE TABLE {$p}krr_student_invoices (
                    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
                    school_id BIGINT UNSIGNED NOT NULL,
                    student_id BIGINT UNSIGNED NOT NULL,
                    fee_structure_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
                    invoice_number VARCHAR(64) NOT NULL,
                    title VARCHAR(180) NOT NULL,
                    total_amount DECIMAL(14,2) NOT NULL DEFAULT 0.00,
                    confirmed_paid DECIMAL(14,2) NOT NULL DEFAULT 0.00,
                    currency VARCHAR(12) NOT NULL DEFAULT 'XAF',
                    due_date DATE NULL,
                    status VARCHAR(32) NOT NULL DEFAULT 'UNPAID',
                    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    PRIMARY KEY (id),
                    UNIQUE KEY uniq_inv (school_id, invoice_number),
                    KEY idx_student_inv (school_id, student_id, status)
                ) {$charset};");

                dbDelta("CREATE TABLE {$p}krr_payment_submissions (
                    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
                    school_id BIGINT UNSIGNED NOT NULL,
                    student_id BIGINT UNSIGNED NOT NULL,
                    invoice_id BIGINT UNSIGNED NOT NULL,
                    parent_wp_user_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
                    submission_ref VARCHAR(64) NOT NULL,
                    payment_method VARCHAR(32) NOT NULL,
                    amount_submitted DECIMAL(14,2) NOT NULL,
                    sender_number VARCHAR(64) NOT NULL,
                    receiving_account_number VARCHAR(64) NOT NULL,
                    transaction_ref VARCHAR(120) NOT NULL,
                    transaction_date VARCHAR(64) NOT NULL,
                    proof_filename VARCHAR(255) NOT NULL DEFAULT '',
                    proof_mime VARCHAR(80) NOT NULL DEFAULT '',
                    status VARCHAR(48) NOT NULL DEFAULT 'PENDING_ADMINISTRATOR_VERIFICATION',
                    reviewer_note TEXT NULL,
                    reviewed_by BIGINT UNSIGNED NOT NULL DEFAULT 0,
                    reviewed_at DATETIME NULL,
                    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    PRIMARY KEY (id),
                    UNIQUE KEY uniq_sub_ref (submission_ref),
                    KEY idx_school_sub (school_id, status, transaction_ref)
                ) {$charset};");

                dbDelta("CREATE TABLE {$p}krr_payment_transactions (
                    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
                    school_id BIGINT UNSIGNED NOT NULL,
                    submission_id BIGINT UNSIGNED NOT NULL,
                    student_id BIGINT UNSIGNED NOT NULL,
                    invoice_id BIGINT UNSIGNED NOT NULL,
                    transaction_ref VARCHAR(120) NOT NULL,
                    payment_method VARCHAR(32) NOT NULL,
                    amount_confirmed DECIMAL(14,2) NOT NULL,
                    currency VARCHAR(12) NOT NULL DEFAULT 'XAF',
                    confirmed_by BIGINT UNSIGNED NOT NULL,
                    confirmed_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    PRIMARY KEY (id),
                    UNIQUE KEY uniq_tx_ref (school_id, payment_method, transaction_ref),
                    UNIQUE KEY uniq_tx_sub (submission_id)
                ) {$charset};");

                dbDelta("CREATE TABLE {$p}krr_financial_ledger (
                    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
                    school_id BIGINT UNSIGNED NOT NULL,
                    student_id BIGINT UNSIGNED NOT NULL,
                    invoice_id BIGINT UNSIGNED NOT NULL,
                    transaction_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
                    entry_type VARCHAR(32) NOT NULL,
                    amount DECIMAL(14,2) NOT NULL,
                    description VARCHAR(255) NOT NULL,
                    created_by BIGINT UNSIGNED NOT NULL,
                    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    PRIMARY KEY (id),
                    KEY idx_school_ledger (school_id, student_id)
                ) {$charset};");

                dbDelta("CREATE TABLE {$p}krr_official_receipts (
                    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
                    school_id BIGINT UNSIGNED NOT NULL,
                    transaction_id BIGINT UNSIGNED NOT NULL,
                    student_id BIGINT UNSIGNED NOT NULL,
                    receipt_number VARCHAR(64) NOT NULL,
                    verification_code VARCHAR(64) NOT NULL,
                    amount DECIMAL(14,2) NOT NULL,
                    currency VARCHAR(12) NOT NULL DEFAULT 'XAF',
                    amount_in_words VARCHAR(255) NOT NULL DEFAULT '',
                    previous_balance DECIMAL(14,2) NOT NULL DEFAULT 0.00,
                    remaining_balance DECIMAL(14,2) NOT NULL DEFAULT 0.00,
                    payment_method VARCHAR(32) NOT NULL,
                    transaction_ref VARCHAR(120) NOT NULL,
                    issued_by_name VARCHAR(180) NOT NULL DEFAULT '',
                    issued_by_title VARCHAR(120) NOT NULL DEFAULT 'School Bursar',
                    status VARCHAR(24) NOT NULL DEFAULT 'ISSUED',
                    issued_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    PRIMARY KEY (id),
                    UNIQUE KEY uniq_rcp_no (receipt_number),
                    UNIQUE KEY uniq_ver_code (verification_code),
                    KEY idx_school_rcp (school_id, student_id)
                ) {$charset};");

                dbDelta("CREATE TABLE {$p}krr_refund_records (
                    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
                    school_id BIGINT UNSIGNED NOT NULL,
                    transaction_id BIGINT UNSIGNED NOT NULL,
                    receipt_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
                    amount DECIMAL(14,2) NOT NULL,
                    reason TEXT NOT NULL,
                    processed_by BIGINT UNSIGNED NOT NULL,
                    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    PRIMARY KEY (id),
                    KEY idx_school_ref (school_id, transaction_id)
                ) {$charset};");
            },

            '005_exams_marks_report_cards' => static function () use ($p, $charset): void {
                dbDelta("CREATE TABLE {$p}krr_assessments (
                    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
                    school_id BIGINT UNSIGNED NOT NULL,
                    academic_year_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
                    term VARCHAR(48) NOT NULL DEFAULT 'Term 1',
                    student_id BIGINT UNSIGNED NOT NULL,
                    class_id BIGINT UNSIGNED NOT NULL,
                    subject_id BIGINT UNSIGNED NOT NULL,
                    ca_score DECIMAL(6,2) NOT NULL DEFAULT 0.00,
                    practical_score DECIMAL(6,2) NOT NULL DEFAULT 0.00,
                    exam_score DECIMAL(6,2) NOT NULL DEFAULT 0.00,
                    total_score DECIMAL(6,2) NOT NULL DEFAULT 0.00,
                    max_score DECIMAL(6,2) NOT NULL DEFAULT 20.00,
                    coefficient DECIMAL(6,2) NOT NULL DEFAULT 1.00,
                    teacher_remark VARCHAR(255) NOT NULL DEFAULT '',
                    status VARCHAR(24) NOT NULL DEFAULT 'DRAFT',
                    teacher_wp_user_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
                    approved_by BIGINT UNSIGNED NOT NULL DEFAULT 0,
                    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    PRIMARY KEY (id),
                    UNIQUE KEY uniq_mark (school_id, term, student_id, subject_id),
                    KEY idx_school_marks (school_id, class_id, term, status)
                ) {$charset};");

                dbDelta("CREATE TABLE {$p}krr_report_cards (
                    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
                    school_id BIGINT UNSIGNED NOT NULL,
                    student_id BIGINT UNSIGNED NOT NULL,
                    class_id BIGINT UNSIGNED NOT NULL,
                    term VARCHAR(48) NOT NULL,
                    verification_code VARCHAR(64) NOT NULL,
                    weighted_average DECIMAL(6,2) NOT NULL DEFAULT 0.00,
                    total_coefficient DECIMAL(8,2) NOT NULL DEFAULT 0.00,
                    subject_count INT NOT NULL DEFAULT 0,
                    snapshot_json LONGTEXT NULL,
                    snapshot_hash CHAR(64) NOT NULL DEFAULT '',
                    status VARCHAR(24) NOT NULL DEFAULT 'VALID',
                    published_by BIGINT UNSIGNED NOT NULL DEFAULT 0,
                    issued_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    PRIMARY KEY (id),
                    UNIQUE KEY uniq_rc_code (verification_code),
                    KEY idx_school_rc (school_id, student_id, term)
                ) {$charset};");

                dbDelta("CREATE TABLE {$p}krr_attendance (
                    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
                    school_id BIGINT UNSIGNED NOT NULL,
                    student_id BIGINT UNSIGNED NOT NULL,
                    class_id BIGINT UNSIGNED NOT NULL,
                    attendance_date DATE NOT NULL,
                    status VARCHAR(24) NOT NULL DEFAULT 'PRESENT',
                    note VARCHAR(255) NOT NULL DEFAULT '',
                    recorded_by BIGINT UNSIGNED NOT NULL,
                    PRIMARY KEY (id),
                    UNIQUE KEY uniq_att (school_id, student_id, attendance_date)
                ) {$charset};");
            },

            '006_saas_modules_audit_logs' => static function () use ($p, $charset): void {
                dbDelta("CREATE TABLE {$p}krr_saas_plans (
                    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
                    code VARCHAR(48) NOT NULL,
                    name_en VARCHAR(120) NOT NULL,
                    name_fr VARCHAR(120) NOT NULL,
                    billing_period VARCHAR(32) NOT NULL DEFAULT 'ANNUAL',
                    duration_days INT NOT NULL DEFAULT 365,
                    price DECIMAL(14,2) NOT NULL DEFAULT 0.00,
                    currency VARCHAR(12) NOT NULL DEFAULT 'XAF',
                    max_students INT NOT NULL DEFAULT 500,
                    max_staff INT NOT NULL DEFAULT 40,
                    is_active TINYINT(1) NOT NULL DEFAULT 1,
                    PRIMARY KEY (id),
                    UNIQUE KEY uniq_plan_code (code)
                ) {$charset};");

                dbDelta("CREATE TABLE {$p}krr_saas_applications (
                    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
                    application_number VARCHAR(64) NOT NULL,
                    school_name VARCHAR(255) NOT NULL,
                    school_type VARCHAR(80) NOT NULL DEFAULT 'Bilingual Secondary',
                    country VARCHAR(100) NOT NULL DEFAULT 'Cameroon',
                    city VARCHAR(120) NOT NULL DEFAULT '',
                    admin_name VARCHAR(180) NOT NULL,
                    admin_email VARCHAR(160) NOT NULL,
                    admin_phone VARCHAR(60) NOT NULL,
                    plan_code VARCHAR(48) NOT NULL DEFAULT 'STARTER',
                    payment_method VARCHAR(32) NOT NULL DEFAULT 'MTN_MOMO',
                    transaction_ref VARCHAR(120) NOT NULL DEFAULT '',
                    amount_submitted DECIMAL(14,2) NOT NULL DEFAULT 0.00,
                    proof_filename VARCHAR(255) NOT NULL DEFAULT '',
                    status VARCHAR(32) NOT NULL DEFAULT 'PENDING_REVIEW',
                    review_note TEXT NULL,
                    created_school_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
                    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    PRIMARY KEY (id),
                    UNIQUE KEY uniq_saas_app (application_number)
                ) {$charset};");

                dbDelta("CREATE TABLE {$p}krr_announcements (
                    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
                    school_id BIGINT UNSIGNED NOT NULL,
                    title VARCHAR(255) NOT NULL,
                    body TEXT NOT NULL,
                    is_public TINYINT(1) NOT NULL DEFAULT 0,
                    created_by BIGINT UNSIGNED NOT NULL,
                    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    PRIMARY KEY (id),
                    KEY idx_school_ann (school_id, is_public)
                ) {$charset};");

                dbDelta("CREATE TABLE {$p}krr_audit_logs (
                    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
                    school_id BIGINT UNSIGNED NULL,
                    actor_wp_user_id BIGINT UNSIGNED NULL,
                    entity_type VARCHAR(64) NOT NULL,
                    entity_id VARCHAR(64) NOT NULL,
                    action VARCHAR(96) NOT NULL,
                    details_json LONGTEXT NULL,
                    ip_address VARCHAR(64) NOT NULL DEFAULT '',
                    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    PRIMARY KEY (id),
                    KEY idx_school_audit (school_id, action, created_at)
                ) {$charset};");
            },

            '007_parity_installments_signatures_notifications' => static function () use ($p, $charset): void {
                dbDelta("CREATE TABLE {$p}krr_installment_plans (
                    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
                    school_id BIGINT UNSIGNED NOT NULL,
                    fee_structure_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
                    title VARCHAR(180) NOT NULL,
                    installment_count INT NOT NULL DEFAULT 3,
                    currency VARCHAR(12) NOT NULL DEFAULT 'XAF',
                    is_active TINYINT(1) NOT NULL DEFAULT 1,
                    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    PRIMARY KEY (id),
                    KEY idx_school_plan (school_id, fee_structure_id)
                ) {$charset};");

                dbDelta("CREATE TABLE {$p}krr_installment_schedules (
                    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
                    school_id BIGINT UNSIGNED NOT NULL,
                    plan_id BIGINT UNSIGNED NOT NULL,
                    student_id BIGINT UNSIGNED NOT NULL,
                    invoice_id BIGINT UNSIGNED NOT NULL,
                    installment_number INT NOT NULL,
                    due_date DATE NOT NULL,
                    amount_due DECIMAL(14,2) NOT NULL DEFAULT 0.00,
                    amount_paid DECIMAL(14,2) NOT NULL DEFAULT 0.00,
                    status VARCHAR(32) NOT NULL DEFAULT 'PENDING',
                    PRIMARY KEY (id),
                    KEY idx_school_sched (school_id, student_id, invoice_id)
                ) {$charset};");

                dbDelta("CREATE TABLE {$p}krr_administrator_signatures (
                    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
                    school_id BIGINT UNSIGNED NOT NULL,
                    wp_user_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
                    signer_name VARCHAR(180) NOT NULL,
                    signer_title VARCHAR(120) NOT NULL DEFAULT 'Principal / Bursar',
                    signature_attachment_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
                    is_default TINYINT(1) NOT NULL DEFAULT 1,
                    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    PRIMARY KEY (id),
                    KEY idx_school_sig (school_id, is_default)
                ) {$charset};");

                dbDelta("CREATE TABLE {$p}krr_scheduled_reminders (
                    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
                    school_id BIGINT UNSIGNED NOT NULL,
                    student_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
                    channel VARCHAR(24) NOT NULL DEFAULT 'EMAIL',
                    recipient VARCHAR(160) NOT NULL,
                    subject VARCHAR(180) NOT NULL DEFAULT 'Fee Reminder',
                    message TEXT NOT NULL,
                    scheduled_for DATETIME NOT NULL,
                    status VARCHAR(32) NOT NULL DEFAULT 'SCHEDULED',
                    sent_at DATETIME NULL,
                    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    PRIMARY KEY (id),
                    KEY idx_school_rem (school_id, status, scheduled_for)
                ) {$charset};");

                dbDelta("CREATE TABLE {$p}krr_notification_logs (
                    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
                    school_id BIGINT UNSIGNED NOT NULL,
                    channel VARCHAR(24) NOT NULL,
                    recipient VARCHAR(160) NOT NULL,
                    subject VARCHAR(180) NOT NULL DEFAULT '',
                    status VARCHAR(32) NOT NULL,
                    detail VARCHAR(255) NOT NULL DEFAULT '',
                    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    PRIMARY KEY (id),
                    KEY idx_school_notif (school_id, channel, status)
                ) {$charset};");
            },
            '008_full_parity_dev_api_inquiries_leave_events' => static function () use ($wpdb, $p, $charset): void {
                dbDelta("CREATE TABLE {$p}krr_contact_inquiries (
                    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
                    reference_code VARCHAR(40) NOT NULL,
                    inquiry_type VARCHAR(48) NOT NULL DEFAULT 'GENERAL_SUPPORT',
                    full_name VARCHAR(180) NOT NULL,
                    email VARCHAR(160) NOT NULL,
                    phone VARCHAR(64) NOT NULL DEFAULT '',
                    school_name VARCHAR(255) NOT NULL DEFAULT '',
                    subject VARCHAR(255) NOT NULL,
                    message TEXT NOT NULL,
                    status VARCHAR(32) NOT NULL DEFAULT 'NEW',
                    admin_notes TEXT NULL,
                    handled_by BIGINT UNSIGNED NOT NULL DEFAULT 0,
                    handled_at DATETIME NULL,
                    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    PRIMARY KEY (id),
                    UNIQUE KEY uniq_inq_ref (reference_code),
                    KEY idx_inq_status (status, created_at)
                ) {$charset};");

                dbDelta("CREATE TABLE {$p}krr_dev_plans (
                    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
                    code VARCHAR(48) NOT NULL,
                    name VARCHAR(120) NOT NULL,
                    description TEXT NULL,
                    price DECIMAL(14,2) NOT NULL DEFAULT 0.00,
                    currency VARCHAR(12) NOT NULL DEFAULT 'XAF',
                    billing_cycle VARCHAR(32) NOT NULL DEFAULT 'MONTHLY',
                    monthly_request_limit INT NOT NULL DEFAULT 10000,
                    rate_limit_per_min INT NOT NULL DEFAULT 60,
                    max_keys INT NOT NULL DEFAULT 3,
                    is_active TINYINT(1) NOT NULL DEFAULT 1,
                    PRIMARY KEY (id),
                    UNIQUE KEY uniq_dev_plan_code (code)
                ) {$charset};");

                dbDelta("CREATE TABLE {$p}krr_dev_accounts (
                    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
                    wp_user_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
                    full_name VARCHAR(180) NOT NULL,
                    company_name VARCHAR(180) NOT NULL DEFAULT '',
                    email VARCHAR(160) NOT NULL,
                    password_hash VARCHAR(255) NOT NULL DEFAULT '',
                    status VARCHAR(32) NOT NULL DEFAULT 'ACTIVE',
                    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    PRIMARY KEY (id),
                    UNIQUE KEY uniq_dev_email (email)
                ) {$charset};");

                dbDelta("CREATE TABLE {$p}krr_dev_orders (
                    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
                    order_ref VARCHAR(48) NOT NULL,
                    dev_account_id BIGINT UNSIGNED NOT NULL,
                    plan_id BIGINT UNSIGNED NOT NULL,
                    payment_method VARCHAR(32) NOT NULL DEFAULT 'MTN_MOMO',
                    amount_submitted DECIMAL(14,2) NOT NULL DEFAULT 0.00,
                    currency VARCHAR(12) NOT NULL DEFAULT 'XAF',
                    transaction_ref VARCHAR(120) NOT NULL DEFAULT '',
                    sender_number VARCHAR(64) NOT NULL DEFAULT '',
                    status VARCHAR(32) NOT NULL DEFAULT 'PENDING_REVIEW',
                    reviewer_notes TEXT NULL,
                    verified_by BIGINT UNSIGNED NOT NULL DEFAULT 0,
                    verified_at DATETIME NULL,
                    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    PRIMARY KEY (id),
                    UNIQUE KEY uniq_dev_order (order_ref),
                    KEY idx_dev_order_acc (dev_account_id, status)
                ) {$charset};");

                dbDelta("CREATE TABLE {$p}krr_dev_keys (
                    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
                    dev_account_id BIGINT UNSIGNED NOT NULL,
                    plan_id BIGINT UNSIGNED NOT NULL,
                    key_name VARCHAR(120) NOT NULL,
                    key_prefix VARCHAR(32) NOT NULL,
                    key_hash CHAR(64) NOT NULL,
                    scopes_json TEXT NULL,
                    monthly_limit INT NOT NULL DEFAULT 10000,
                    requests_this_month INT NOT NULL DEFAULT 0,
                    status VARCHAR(24) NOT NULL DEFAULT 'ACTIVE',
                    last_used_at DATETIME NULL,
                    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    PRIMARY KEY (id),
                    UNIQUE KEY uniq_dev_key_hash (key_hash),
                    KEY idx_dev_key_acc (dev_account_id, status)
                ) {$charset};");

                dbDelta("CREATE TABLE {$p}krr_dev_usage_logs (
                    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
                    dev_key_id BIGINT UNSIGNED NOT NULL,
                    endpoint VARCHAR(180) NOT NULL,
                    method VARCHAR(16) NOT NULL,
                    status_code INT NOT NULL DEFAULT 200,
                    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    PRIMARY KEY (id),
                    KEY idx_dev_usage_key (dev_key_id, created_at)
                ) {$charset};");

                dbDelta("CREATE TABLE {$p}krr_school_events (
                    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
                    school_id BIGINT UNSIGNED NOT NULL,
                    title_en VARCHAR(200) NOT NULL,
                    title_fr VARCHAR(200) NOT NULL DEFAULT '',
                    event_type VARCHAR(48) NOT NULL DEFAULT 'ACADEMIC',
                    start_date DATE NOT NULL,
                    end_date DATE NULL,
                    location VARCHAR(180) NOT NULL DEFAULT '',
                    description TEXT NULL,
                    is_public TINYINT(1) NOT NULL DEFAULT 1,
                    created_by BIGINT UNSIGNED NOT NULL DEFAULT 0,
                    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    PRIMARY KEY (id),
                    KEY idx_school_event (school_id, start_date, is_public)
                ) {$charset};");

                dbDelta("CREATE TABLE {$p}krr_leave_requests (
                    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
                    school_id BIGINT UNSIGNED NOT NULL,
                    requester_wp_user_id BIGINT UNSIGNED NOT NULL,
                    student_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
                    leave_type VARCHAR(48) NOT NULL DEFAULT 'MEDICAL',
                    start_date DATE NOT NULL,
                    end_date DATE NOT NULL,
                    reason TEXT NOT NULL,
                    status VARCHAR(32) NOT NULL DEFAULT 'PENDING',
                    review_note TEXT NULL,
                    reviewed_by BIGINT UNSIGNED NOT NULL DEFAULT 0,
                    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    PRIMARY KEY (id),
                    KEY idx_school_leave (school_id, status, requester_wp_user_id)
                ) {$charset};");

                dbDelta("CREATE TABLE {$p}krr_technical_trades (
                    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
                    school_id BIGINT UNSIGNED NOT NULL,
                    system_code VARCHAR(32) NOT NULL DEFAULT 'ANGLOPHONE',
                    code VARCHAR(40) NOT NULL,
                    name_en VARCHAR(160) NOT NULL,
                    name_fr VARCHAR(160) NOT NULL DEFAULT '',
                    practical_focus VARCHAR(255) NOT NULL DEFAULT '',
                    is_active TINYINT(1) NOT NULL DEFAULT 1,
                    PRIMARY KEY (id),
                    KEY idx_school_trade (school_id, system_code)
                ) {$charset};");

                dbDelta("CREATE TABLE {$p}krr_education_streams (
                    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
                    school_id BIGINT UNSIGNED NOT NULL,
                    system_code VARCHAR(32) NOT NULL DEFAULT 'ANGLOPHONE',
                    pathway_type VARCHAR(32) NOT NULL DEFAULT 'GENERAL',
                    code VARCHAR(40) NOT NULL,
                    name_en VARCHAR(160) NOT NULL,
                    name_fr VARCHAR(160) NOT NULL DEFAULT '',
                    exam_board VARCHAR(120) NOT NULL DEFAULT '',
                    is_active TINYINT(1) NOT NULL DEFAULT 1,
                    PRIMARY KEY (id),
                    KEY idx_school_stream (school_id, system_code)
                ) {$charset};");

                $alters = [
                    [$p . 'krr_assessments', 'class_test_score', 'DECIMAL(6,2) NOT NULL DEFAULT 0.00'],
                    [$p . 'krr_assessments', 'assignment_score', 'DECIMAL(6,2) NOT NULL DEFAULT 0.00'],
                    [$p . 'krr_assessments', 'review_note', "VARCHAR(255) NOT NULL DEFAULT ''"],
                    [$p . 'krr_saas_applications', 'admin_password_hash', "VARCHAR(255) NOT NULL DEFAULT ''"],
                    [$p . 'krr_saas_applications', 'info_request_message', 'TEXT NULL'],
                    [$p . 'krr_saas_applications', 'rejection_reason', 'TEXT NULL'],
                    [$p . 'krr_saas_plans', 'description_en', 'TEXT NULL'],
                    [$p . 'krr_saas_plans', 'description_fr', 'TEXT NULL'],
                    [$p . 'krr_saas_plans', 'features_json', 'LONGTEXT NULL'],
                    [$p . 'krr_saas_plans', 'is_featured', 'TINYINT(1) NOT NULL DEFAULT 0'],
                ];
                foreach ($alters as [$tbl, $col, $def]) {
                    $colExists = $wpdb->get_var($wpdb->prepare("SHOW COLUMNS FROM {$tbl} LIKE %s", $col));
                    if (!$colExists) {
                        $wpdb->query("ALTER TABLE {$tbl} ADD COLUMN {$col} {$def}");
                    }
                }
            },
        ];

        foreach ($migrations as $version => $runner) {
            if (!isset($applied[$version])) {
                $runner();
                $wpdb->insert($migrationsTable, ['version' => $version]);
            }
        }

        update_option('krr_global_db_version', KRR_GLOBAL_DB_VERSION);
    }

    public static function seed_defaults_if_empty(): void
    {
        global $wpdb;
        $plansTable = $wpdb->prefix . 'krr_saas_plans';
        $count = (int) $wpdb->get_var("SELECT COUNT(*) FROM {$plansTable}");
        if ($count === 0) {
            $wpdb->insert($plansTable, [
                'code' => 'STARTER',
                'name_en' => 'Starter Campus',
                'name_fr' => 'Forfait Démarrage',
                'description_en' => 'Online admissions, class fee invoices, Mobile Money proof verification, and official A4 PDF receipts for growing schools.',
                'description_fr' => 'Inscriptions en ligne, facturation des frais, vérification Mobile Money et reçus PDF officiels.',
                'billing_period' => 'ANNUAL',
                'duration_days' => 365,
                'price' => 120000,
                'currency' => 'XAF',
                'max_students' => 350,
                'max_staff' => 35,
                'features_json' => wp_json_encode([
                    'Up to 350 active students & 35 staff',
                    'Online Admissions + Document Uploads',
                    'MTN MoMo & Orange Money Verification',
                    'Official A4 QR-Verified PDF Receipts',
                    'Bilingual English & French Portals',
                ]),
                'is_featured' => 0,
                'is_active' => 1,
            ]);
            $wpdb->insert($plansTable, [
                'code' => 'STANDARD_BILINGUAL',
                'name_en' => 'Standard Bilingual',
                'name_fr' => 'Standard Bilingue',
                'description_en' => 'Anglophone & Francophone General + Technical education management, report card scanner, installments, and parent/student portals.',
                'description_fr' => 'Gestion complète bilingue général & technique, scanner de bulletins, échéanciers et portails parents/élèves.',
                'billing_period' => 'ANNUAL',
                'duration_days' => 365,
                'price' => 250000,
                'currency' => 'XAF',
                'max_students' => 1200,
                'max_staff' => 120,
                'features_json' => wp_json_encode([
                    'Up to 1,200 students & 120 staff',
                    'Anglophone & Francophone General + Technical Trades',
                    'Anti-Fraud Report Card Hash & Arithmetic Scanner',
                    'Installments, Reversals & Automated Reminders',
                    'Student, Parent, Teacher & Bursar Portals',
                ]),
                'is_featured' => 1,
                'is_active' => 1,
            ]);
            $wpdb->insert($plansTable, [
                'code' => 'ENTERPRISE',
                'name_en' => 'Enterprise Multi-Campus',
                'name_fr' => 'Entreprise Multi-Campus',
                'description_en' => 'High-capacity institutional plan with expanded quotas, transport/library/boarding suite, and custom digital administrator signatures.',
                'description_fr' => 'Forfait institutionnel haute capacité avec modules transport, bibliothèque, internat et signatures numériques.',
                'billing_period' => 'ANNUAL',
                'duration_days' => 365,
                'price' => 480000,
                'currency' => 'XAF',
                'max_students' => 5000,
                'max_staff' => 400,
                'features_json' => wp_json_encode([
                    'Up to 5,000 students & 400 staff',
                    'Library, Transport & Boarding Campus Suite',
                    'Digital Admin Signatures & Custom Branding',
                    'Dedicated Billing & Priority Support',
                ]),
                'is_featured' => 0,
                'is_active' => 1,
            ]);
        }

        $devPlansTable = $wpdb->prefix . 'krr_dev_plans';
        if ($wpdb->get_var($wpdb->prepare('SHOW TABLES LIKE %s', $devPlansTable)) === $devPlansTable) {
            $devCount = (int) $wpdb->get_var("SELECT COUNT(*) FROM {$devPlansTable}");
            if ($devCount === 0) {
                $wpdb->insert($devPlansTable, [
                    'code' => 'DEV_STARTER',
                    'name' => 'Developer Starter API',
                    'description' => 'Read public school directories and verify official receipts & report cards from external websites or mobile apps.',
                    'price' => 25000,
                    'currency' => 'XAF',
                    'billing_cycle' => 'MONTHLY',
                    'monthly_request_limit' => 25000,
                    'rate_limit_per_min' => 60,
                    'max_keys' => 2,
                    'is_active' => 1,
                ]);
                $wpdb->insert($devPlansTable, [
                    'code' => 'DEV_PRO',
                    'name' => 'Developer Pro Integration',
                    'description' => 'Higher request volume for partner school websites, student fee verification portals, and accounting connectors.',
                    'price' => 75000,
                    'currency' => 'XAF',
                    'billing_cycle' => 'MONTHLY',
                    'monthly_request_limit' => 250000,
                    'rate_limit_per_min' => 240,
                    'max_keys' => 5,
                    'is_active' => 1,
                ]);
                $wpdb->insert($devPlansTable, [
                    'code' => 'DEV_ENTERPRISE',
                    'name' => 'Enterprise District API',
                    'description' => 'High-throughput district and ministry integration quota with multi-key management.',
                    'price' => 180000,
                    'currency' => 'XAF',
                    'billing_cycle' => 'MONTHLY',
                    'monthly_request_limit' => 1000000,
                    'rate_limit_per_min' => 600,
                    'max_keys' => 15,
                    'is_active' => 1,
                ]);
            }
        }

        if (get_option('krr_global_platform_settings', '') === '') {
            add_option('krr_global_platform_settings', self::get_default_platform_settings());
        }
    }
}
