CREATE TABLE IF NOT EXISTS gps_provider_devices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  provider TEXT NOT NULL CHECK (provider IN ('WIMU', 'CATAPULT', 'STATSPORTS', 'PLAYERTEK', 'OTHER')),
  device_id TEXT NOT NULL,
  player_id UUID NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  valid_from DATE NOT NULL DEFAULT CURRENT_DATE,
  valid_to DATE,
  mapping_confidence NUMERIC(3,2) CHECK (mapping_confidence BETWEEN 0 AND 1),
  mapping_source TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organization_id, provider, device_id, valid_from)
);
CREATE INDEX IF NOT EXISTS idx_gps_devices_player ON gps_provider_devices(player_id);
CREATE INDEX IF NOT EXISTS idx_gps_devices_org ON gps_provider_devices(organization_id);
CREATE INDEX IF NOT EXISTS idx_gps_devices_lookup ON gps_provider_devices(organization_id, provider, device_id);
ALTER TABLE gps_provider_devices ENABLE ROW LEVEL SECURITY;
CREATE POLICY "gps_devices_org_select" ON gps_provider_devices FOR SELECT TO authenticated USING (organization_id IN (SELECT organization_id FROM user_organization_roles WHERE user_id = auth.uid()));
CREATE POLICY "gps_devices_org_insert" ON gps_provider_devices FOR INSERT TO authenticated WITH CHECK (organization_id IN (SELECT organization_id FROM user_organization_roles WHERE user_id = auth.uid()));
CREATE POLICY "gps_devices_org_update" ON gps_provider_devices FOR UPDATE TO authenticated USING (organization_id IN (SELECT organization_id FROM user_organization_roles WHERE user_id = auth.uid()));
CREATE POLICY "gps_devices_service_role" ON gps_provider_devices FOR ALL TO service_role USING (true) WITH CHECK (true);
