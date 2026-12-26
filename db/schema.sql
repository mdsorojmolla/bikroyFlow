-- BikroyFlow production design for PostgreSQL. Not running in the browser demo.
-- The API sets app.user_id inside each transaction after it has checked the sign-in.
CREATE TYPE member_role AS ENUM ('Owner','Sales Staff','Inventory Staff','Reseller');
CREATE TYPE order_status AS ENUM ('Draft','Confirmed','Packed','Shipped','Delivered','Cancelled','Returned');
CREATE TYPE pay_method AS ENUM ('bKash','Nagad','Rocket','Bank','Cash on delivery');
CREATE TYPE pay_status AS ENUM ('Submitted','Verified','Rejected','Pending','Collected');

CREATE TABLE businesses (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL, kind text NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE members (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), business_id uuid NOT NULL REFERENCES businesses, user_id uuid NOT NULL, name text NOT NULL, role member_role NOT NULL, UNIQUE (business_id, user_id), UNIQUE (business_id, id));
CREATE TABLE products (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), business_id uuid NOT NULL REFERENCES businesses, name text NOT NULL, aliases text[] NOT NULL DEFAULT '{}', UNIQUE (business_id, id));
CREATE TABLE variants (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), business_id uuid NOT NULL REFERENCES businesses, product_id uuid NOT NULL, sku text NOT NULL, size text, color text,
  price int NOT NULL CHECK (price >= 0), reseller_price int NOT NULL CHECK (reseller_price >= 0), cost int NOT NULL CHECK (cost >= 0), on_hand int NOT NULL CHECK (on_hand >= 0), reserved int NOT NULL DEFAULT 0 CHECK (reserved >= 0 AND reserved <= on_hand), low_at int NOT NULL DEFAULT 4,
  UNIQUE (business_id, sku), UNIQUE (business_id, id), FOREIGN KEY (business_id, product_id) REFERENCES products (business_id, id));
CREATE TABLE customers (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), business_id uuid NOT NULL REFERENCES businesses, name text NOT NULL, phone text NOT NULL, area text, consent_at timestamptz, UNIQUE (business_id, id));
CREATE TABLE messages (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), business_id uuid NOT NULL REFERENCES businesses, customer_id uuid NOT NULL, channel text NOT NULL, body text NOT NULL, received_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (business_id, id), FOREIGN KEY (business_id, customer_id) REFERENCES customers (business_id, id));
CREATE TABLE orders (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), business_id uuid NOT NULL REFERENCES businesses, customer_id uuid NOT NULL, message_id uuid, status order_status NOT NULL DEFAULT 'Draft', area text NOT NULL, pay_method pay_method NOT NULL,
  subtotal int NOT NULL CHECK (subtotal >= 0), discount int NOT NULL DEFAULT 0 CHECK (discount BETWEEN 0 AND subtotal), delivery int NOT NULL CHECK (delivery >= 0), total int NOT NULL CHECK (total = subtotal - discount + delivery),
  created_by uuid NOT NULL, resellable boolean, created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (business_id, message_id), -- R5
  UNIQUE (business_id, id), FOREIGN KEY (business_id, customer_id) REFERENCES customers (business_id, id), FOREIGN KEY (business_id, message_id) REFERENCES messages (business_id, id), FOREIGN KEY (business_id, created_by) REFERENCES members (business_id, id));
CREATE TABLE order_items (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), business_id uuid NOT NULL REFERENCES businesses, order_id uuid NOT NULL, variant_id uuid NOT NULL, quantity int NOT NULL CHECK (quantity > 0), price int NOT NULL CHECK (price >= 0),
  FOREIGN KEY (business_id, order_id) REFERENCES orders (business_id, id), FOREIGN KEY (business_id, variant_id) REFERENCES variants (business_id, id));
CREATE TABLE stock_movements (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), business_id uuid NOT NULL REFERENCES businesses, variant_id uuid NOT NULL, order_id uuid, kind text NOT NULL, quantity int NOT NULL, by_member uuid, at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (business_id, variant_id) REFERENCES variants (business_id, id), FOREIGN KEY (business_id, order_id) REFERENCES orders (business_id, id));
CREATE TABLE payments (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), business_id uuid NOT NULL REFERENCES businesses, order_id uuid NOT NULL, method pay_method NOT NULL, trx_id text, amount int NOT NULL CHECK (amount >= 0), status pay_status NOT NULL, decided_by uuid, at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (business_id, method, trx_id), -- R6
  FOREIGN KEY (business_id, order_id) REFERENCES orders (business_id, id));
CREATE TABLE shipments (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), business_id uuid NOT NULL REFERENCES businesses, order_id uuid NOT NULL, courier text NOT NULL, status text NOT NULL, at timestamptz NOT NULL DEFAULT now(), FOREIGN KEY (business_id, order_id) REFERENCES orders (business_id, id));
CREATE TABLE policies (id text NOT NULL, business_id uuid NOT NULL REFERENCES businesses, topic text NOT NULL, body text NOT NULL, PRIMARY KEY (business_id, id));
CREATE TABLE preferences (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), business_id uuid NOT NULL REFERENCES businesses, customer_id uuid NOT NULL, key text NOT NULL, value text NOT NULL, approved_by uuid NOT NULL, expires_at timestamptz NOT NULL DEFAULT now() + interval '90 days', FOREIGN KEY (business_id, customer_id) REFERENCES customers (business_id, id));
CREATE TABLE ai_runs (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), business_id uuid NOT NULL REFERENCES businesses, agent text NOT NULL, mode text NOT NULL, input_id text NOT NULL, sources text[] NOT NULL, output jsonb NOT NULL, check_result text NOT NULL, approver uuid, at timestamptz NOT NULL DEFAULT now());
CREATE TABLE approvals (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), business_id uuid NOT NULL REFERENCES businesses, action text NOT NULL, target text NOT NULL, by_member uuid NOT NULL, at timestamptz NOT NULL DEFAULT now());
CREATE TABLE audit_log (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), business_id uuid NOT NULL REFERENCES businesses, actor uuid, action text NOT NULL, target text NOT NULL, result text NOT NULL, at timestamptz NOT NULL DEFAULT now());

-- R9: a row is visible only to members of its business. The helper avoids recursion on members.
CREATE FUNCTION my_businesses() RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$ SELECT business_id FROM members WHERE user_id = current_setting('app.user_id', true)::uuid $$;
CREATE FUNCTION my_role(b uuid) RETURNS member_role LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$ SELECT role FROM members WHERE business_id = b AND user_id = current_setting('app.user_id', true)::uuid $$;
ALTER TABLE businesses ENABLE ROW LEVEL SECURITY; ALTER TABLE businesses FORCE ROW LEVEL SECURITY;
CREATE POLICY own_business ON businesses USING (id IN (SELECT my_businesses()));
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['members','products','customers','messages','order_items','stock_movements','shipments','policies','preferences','ai_runs','approvals'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t); EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY same_business ON %I USING (business_id IN (SELECT my_businesses()) AND my_role(business_id) <> ''Reseller'') WITH CHECK (business_id IN (SELECT my_businesses()) AND my_role(business_id) <> ''Reseller'')', t);
  END LOOP; END $$;
-- R10: resellers read their own orders only. Cost columns are served to Owners through the API, never to resellers.
ALTER TABLE orders ENABLE ROW LEVEL SECURITY; ALTER TABLE orders FORCE ROW LEVEL SECURITY;
CREATE POLICY read_orders ON orders FOR SELECT USING (business_id IN (SELECT my_businesses()) AND (my_role(business_id) <> 'Reseller' OR created_by IN (SELECT id FROM members WHERE user_id = current_setting('app.user_id', true)::uuid)));
CREATE POLICY write_orders ON orders FOR INSERT WITH CHECK (my_role(business_id) IN ('Owner','Sales Staff'));
CREATE POLICY change_orders ON orders FOR UPDATE USING (my_role(business_id) IN ('Owner','Sales Staff')) WITH CHECK (my_role(business_id) IN ('Owner','Sales Staff'));
ALTER TABLE variants ENABLE ROW LEVEL SECURITY; ALTER TABLE variants FORCE ROW LEVEL SECURITY;
CREATE POLICY staff_variants ON variants USING (my_role(business_id) IN ('Owner','Sales Staff','Inventory Staff')) WITH CHECK (my_role(business_id) IN ('Owner','Inventory Staff'));
CREATE VIEW reseller_catalogue AS SELECT id, business_id, product_id, sku, size, color, reseller_price AS price, on_hand - reserved AS available FROM variants WHERE business_id IN (SELECT my_businesses());
ALTER TABLE payments ENABLE ROW LEVEL SECURITY; ALTER TABLE payments FORCE ROW LEVEL SECURITY;
CREATE POLICY read_payments ON payments FOR SELECT USING (my_role(business_id) IN ('Owner','Sales Staff'));
CREATE POLICY submit_payments ON payments FOR INSERT WITH CHECK (my_role(business_id) IN ('Owner','Sales Staff') AND status IN ('Submitted','Pending'));
CREATE POLICY decide_payments ON payments FOR UPDATE USING (my_role(business_id) = 'Owner' OR (my_role(business_id) = 'Sales Staff' AND method = 'Cash on delivery')) WITH CHECK (my_role(business_id) = 'Owner' OR (my_role(business_id) = 'Sales Staff' AND method = 'Cash on delivery'));
-- Audit records are append only: they can be read and added, never changed.
ALTER TABLE audit_log ENABLE ROW LEVEL SECURITY; ALTER TABLE audit_log FORCE ROW LEVEL SECURITY;
CREATE POLICY read_audit ON audit_log FOR SELECT USING (my_role(business_id) IN ('Owner','Sales Staff'));
CREATE POLICY add_audit ON audit_log FOR INSERT WITH CHECK (business_id IN (SELECT my_businesses()));
