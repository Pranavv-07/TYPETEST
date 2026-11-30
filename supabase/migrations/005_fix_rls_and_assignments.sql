-- ============================================================================
-- TYPETEST INSTITUTIONAL TYPING EXAMINATION PLATFORM
-- Migration 005: Idempotent RLS & Column Compatibility Fix
-- Run this in Supabase SQL Editor if logins fail or assigned tests are hidden
-- ============================================================================

-- 1. Ensure optional compatibility columns exist
ALTER TABLE students ADD COLUMN IF NOT EXISTS username TEXT;
ALTER TABLE students ADD COLUMN IF NOT EXISTS password_hash TEXT;
ALTER TABLE admins ADD COLUMN IF NOT EXISTS password_hash TEXT;
ALTER TABLE trainers ADD COLUMN IF NOT EXISTS password_hash TEXT;

-- 2. Refresh test_assignments & tests policies so custom-auth clients can read & manage assignments
DROP POLICY IF EXISTS test_assignments_select ON test_assignments;
DROP POLICY IF EXISTS test_assignments_manage ON test_assignments;
CREATE POLICY test_assignments_select ON test_assignments FOR SELECT USING (
    student_id = get_current_student_id() OR
    class_id IN (SELECT class_id FROM students WHERE id = get_current_student_id()) OR
    is_trainer_user() OR
    is_admin_user() OR
    get_auth_role() = 'anon'
);
CREATE POLICY test_assignments_manage ON test_assignments FOR ALL USING (
    is_trainer_user() OR
    is_admin_user() OR
    get_auth_role() = 'anon'
);

DROP POLICY IF EXISTS tests_select_policy ON tests;
DROP POLICY IF EXISTS tests_insert_policy ON tests;
DROP POLICY IF EXISTS tests_update_policy ON tests;
DROP POLICY IF EXISTS tests_delete_policy ON tests;
CREATE POLICY tests_select_policy ON tests FOR SELECT USING (
    is_prebuilt = true OR
    status = 'active' OR
    is_trainer_user() OR
    is_admin_user() OR
    get_auth_role() = 'anon'
);
CREATE POLICY tests_insert_policy ON tests FOR INSERT WITH CHECK (
    is_trainer_user() OR is_admin_user() OR get_auth_role() = 'anon'
);
CREATE POLICY tests_update_policy ON tests FOR UPDATE USING (
    is_trainer_user() OR is_admin_user() OR get_auth_role() = 'anon'
);
CREATE POLICY tests_delete_policy ON tests FOR DELETE USING (
    is_admin_user() OR get_auth_role() = 'anon'
);

-- 3. Refresh student/admin/trainer/class/attempt read & write policies for custom-auth client
DROP POLICY IF EXISTS students_select_policy ON students;
DROP POLICY IF EXISTS students_insert_admin ON students;
DROP POLICY IF EXISTS students_update_admin ON students;
DROP POLICY IF EXISTS students_delete_admin ON students;
CREATE POLICY students_select_policy ON students FOR SELECT USING (
    id = get_current_student_id() OR
    auth_user_id = get_auth_uid() OR
    is_trainer_user() OR
    is_admin_user() OR
    get_auth_role() = 'anon'
);
CREATE POLICY students_insert_admin ON students FOR INSERT WITH CHECK (
    is_admin_user() OR get_auth_role() = 'anon'
);
CREATE POLICY students_update_admin ON students FOR UPDATE USING (
    is_admin_user() OR id = get_current_student_id() OR get_auth_role() = 'anon'
);
CREATE POLICY students_delete_admin ON students FOR DELETE USING (
    is_admin_user() OR get_auth_role() = 'anon'
);

DROP POLICY IF EXISTS admins_select_policy ON admins;
DROP POLICY IF EXISTS admins_manage_policy ON admins;
CREATE POLICY admins_select_policy ON admins FOR SELECT USING (
    is_admin_user() OR get_auth_role() = 'anon'
);
CREATE POLICY admins_manage_policy ON admins FOR ALL USING (
    is_admin_user() OR get_auth_role() = 'anon'
);

DROP POLICY IF EXISTS trainers_insert_admin ON trainers;
DROP POLICY IF EXISTS trainers_update_admin ON trainers;
DROP POLICY IF EXISTS trainers_delete_admin ON trainers;
CREATE POLICY trainers_insert_admin ON trainers FOR INSERT WITH CHECK (
    is_admin_user() OR get_auth_role() = 'anon'
);
CREATE POLICY trainers_update_admin ON trainers FOR UPDATE USING (
    is_admin_user() OR get_auth_role() = 'anon'
);
CREATE POLICY trainers_delete_admin ON trainers FOR DELETE USING (
    is_admin_user() OR get_auth_role() = 'anon'
);

DROP POLICY IF EXISTS attempts_select_policy ON attempts;
DROP POLICY IF EXISTS attempts_insert_policy ON attempts;
DROP POLICY IF EXISTS attempts_update_policy ON attempts;
CREATE POLICY attempts_select_policy ON attempts FOR SELECT USING (
    student_id = get_current_student_id() OR
    student_id IN (SELECT id FROM students WHERE auth_user_id = get_auth_uid()) OR
    is_trainer_user() OR
    is_admin_user() OR
    get_auth_role() = 'anon'
);
CREATE POLICY attempts_insert_policy ON attempts FOR INSERT WITH CHECK (
    student_id = get_current_student_id() OR
    student_id IN (SELECT id FROM students WHERE auth_user_id = get_auth_uid()) OR
    is_admin_user() OR
    get_auth_role() = 'anon'
);
CREATE POLICY attempts_update_policy ON attempts FOR UPDATE USING (
    (student_id = get_current_student_id() AND status = 'in_progress') OR
    is_trainer_user() OR
    is_admin_user() OR
    get_auth_role() = 'anon'
);
