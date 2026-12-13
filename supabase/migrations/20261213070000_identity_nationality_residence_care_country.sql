-- Standardize ISO 3166-1 alpha-2 nationality and residence columns on profiles
-- while keeping care_country explicit and never silently derived (#1046).

BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

-- 1) Canonical ISO 3166-1 alpha-2 country catalog (reference lookup for authenticated callers).
CREATE TABLE IF NOT EXISTS public.iso_countries (
  code text PRIMARY KEY CHECK (code ~ '^[A-Z]{2}$'),
  name_es text NOT NULL,
  name_pt text NOT NULL,
  is_care_country boolean NOT NULL DEFAULT false,
  active boolean NOT NULL DEFAULT true
);

INSERT INTO public.iso_countries (code, name_es, name_pt, is_care_country, active)
VALUES
  ('AD', 'Andorra', 'Andorra', false, true),
  ('AE', 'Emiratos Árabes Unidos', 'Emirados Árabes Unidos', false, true),
  ('AF', 'Afganistán', 'Afeganistão', false, true),
  ('AG', 'Antigua y Barbuda', 'Antígua e Barbuda', false, true),
  ('AI', 'Anguila', 'Anguila', false, true),
  ('AL', 'Albania', 'Albânia', false, true),
  ('AM', 'Armenia', 'Armênia', false, true),
  ('AO', 'Angola', 'Angola', false, true),
  ('AQ', 'Antártida', 'Antártida', false, true),
  ('AR', 'Argentina', 'Argentina', true, true),
  ('AS', 'Samoa Americana', 'Samoa Americana', false, true),
  ('AT', 'Austria', 'Áustria', false, true),
  ('AU', 'Australia', 'Austrália', false, true),
  ('AW', 'Aruba', 'Aruba', false, true),
  ('AX', 'Islas Aland', 'Ilhas Aland', false, true),
  ('AZ', 'Azerbaiyán', 'Azerbaijão', false, true),
  ('BA', 'Bosnia y Herzegovina', 'Bósnia e Herzegovina', false, true),
  ('BB', 'Barbados', 'Barbados', false, true),
  ('BD', 'Bangladés', 'Bangladesh', false, true),
  ('BE', 'Bélgica', 'Bélgica', false, true),
  ('BF', 'Burkina Faso', 'Burquina Faso', false, true),
  ('BG', 'Bulgaria', 'Bulgária', false, true),
  ('BH', 'Baréin', 'Barein', false, true),
  ('BI', 'Burundi', 'Burundi', false, true),
  ('BJ', 'Benín', 'Benin', false, true),
  ('BL', 'San Bartolomé', 'São Bartolomeu', false, true),
  ('BM', 'Bermudas', 'Bermudas', false, true),
  ('BN', 'Brunéi', 'Brunei', false, true),
  ('BO', 'Bolivia', 'Bolívia', false, true),
  ('BQ', 'Caribe neerlandés', 'Países Baixos Caribenhos', false, true),
  ('BR', 'Brasil', 'Brasil', true, true),
  ('BS', 'Bahamas', 'Bahamas', false, true),
  ('BT', 'Bután', 'Butão', false, true),
  ('BV', 'Isla Bouvet', 'Ilha Bouvet', false, true),
  ('BW', 'Botsuana', 'Botsuana', false, true),
  ('BY', 'Bielorrusia', 'Bielorrússia', false, true),
  ('BZ', 'Belice', 'Belize', false, true),
  ('CA', 'Canadá', 'Canadá', false, true),
  ('CC', 'Islas Cocos', 'Ilhas Cocos (Keeling)', false, true),
  ('CD', 'República Democrática del Congo', 'Congo - Kinshasa', false, true),
  ('CF', 'República Centroafricana', 'República Centro-Africana', false, true),
  ('CG', 'Congo', 'República do Congo', false, true),
  ('CH', 'Suiza', 'Suíça', false, true),
  ('CI', 'Côte d’Ivoire', 'Costa do Marfim', false, true),
  ('CK', 'Islas Cook', 'Ilhas Cook', false, true),
  ('CL', 'Chile', 'Chile', false, true),
  ('CM', 'Camerún', 'Camarões', false, true),
  ('CN', 'China', 'China', false, true),
  ('CO', 'Colombia', 'Colômbia', false, true),
  ('CR', 'Costa Rica', 'Costa Rica', false, true),
  ('CU', 'Cuba', 'Cuba', false, true),
  ('CV', 'Cabo Verde', 'Cabo Verde', false, true),
  ('CW', 'Curazao', 'Curaçao', false, true),
  ('CX', 'Isla de Navidad', 'Ilha Christmas', false, true),
  ('CY', 'Chipre', 'Chipre', false, true),
  ('CZ', 'Chequia', 'Tchéquia', false, true),
  ('DE', 'Alemania', 'Alemanha', false, true),
  ('DJ', 'Yibuti', 'Djibuti', false, true),
  ('DK', 'Dinamarca', 'Dinamarca', false, true),
  ('DM', 'Dominica', 'Dominica', false, true),
  ('DO', 'República Dominicana', 'República Dominicana', false, true),
  ('DZ', 'Argelia', 'Argélia', false, true),
  ('EC', 'Ecuador', 'Equador', false, true),
  ('EE', 'Estonia', 'Estônia', false, true),
  ('EG', 'Egipto', 'Egito', false, true),
  ('EH', 'Sáhara Occidental', 'Saara Ocidental', false, true),
  ('ER', 'Eritrea', 'Eritreia', false, true),
  ('ES', 'España', 'Espanha', false, true),
  ('ET', 'Etiopía', 'Etiópia', false, true),
  ('FI', 'Finlandia', 'Finlândia', false, true),
  ('FJ', 'Fiyi', 'Fiji', false, true),
  ('FK', 'Islas Malvinas', 'Ilhas Malvinas', false, true),
  ('FM', 'Micronesia', 'Micronésia', false, true),
  ('FO', 'Islas Feroe', 'Ilhas Faroé', false, true),
  ('FR', 'Francia', 'França', false, true),
  ('GA', 'Gabón', 'Gabão', false, true),
  ('GB', 'Reino Unido', 'Reino Unido', false, true),
  ('GD', 'Granada', 'Granada', false, true),
  ('GE', 'Georgia', 'Geórgia', false, true),
  ('GF', 'Guayana Francesa', 'Guiana Francesa', false, true),
  ('GG', 'Guernesey', 'Guernsey', false, true),
  ('GH', 'Ghana', 'Gana', false, true),
  ('GI', 'Gibraltar', 'Gibraltar', false, true),
  ('GL', 'Groenlandia', 'Groenlândia', false, true),
  ('GM', 'Gambia', 'Gâmbia', false, true),
  ('GN', 'Guinea', 'Guiné', false, true),
  ('GP', 'Guadalupe', 'Guadalupe', false, true),
  ('GQ', 'Guinea Ecuatorial', 'Guiné Equatorial', false, true),
  ('GR', 'Grecia', 'Grécia', false, true),
  ('GS', 'Islas Georgia del Sur y Sandwich del Sur', 'Ilhas Geórgia do Sul e Sandwich do Sul', false, true),
  ('GT', 'Guatemala', 'Guatemala', false, true),
  ('GU', 'Guam', 'Guam', false, true),
  ('GW', 'Guinea-Bisáu', 'Guiné-Bissau', false, true),
  ('GY', 'Guyana', 'Guiana', false, true),
  ('HK', 'RAE de Hong Kong (China)', 'Hong Kong, RAE da China', false, true),
  ('HM', 'Islas Heard y McDonald', 'Ilhas Heard e McDonald', false, true),
  ('HN', 'Honduras', 'Honduras', false, true),
  ('HR', 'Croacia', 'Croácia', false, true),
  ('HT', 'Haití', 'Haiti', false, true),
  ('HU', 'Hungría', 'Hungria', false, true),
  ('ID', 'Indonesia', 'Indonésia', false, true),
  ('IE', 'Irlanda', 'Irlanda', false, true),
  ('IL', 'Israel', 'Israel', false, true),
  ('IM', 'Isla de Man', 'Ilha de Man', false, true),
  ('IN', 'India', 'Índia', false, true),
  ('IO', 'Territorio Británico del Océano Índico', 'Território Britânico do Oceano Índico', false, true),
  ('IQ', 'Irak', 'Iraque', false, true),
  ('IR', 'Irán', 'Irã', false, true),
  ('IS', 'Islandia', 'Islândia', false, true),
  ('IT', 'Italia', 'Itália', false, true),
  ('JE', 'Jersey', 'Jersey', false, true),
  ('JM', 'Jamaica', 'Jamaica', false, true),
  ('JO', 'Jordania', 'Jordânia', false, true),
  ('JP', 'Japón', 'Japão', false, true),
  ('KE', 'Kenia', 'Quênia', false, true),
  ('KG', 'Kirguistán', 'Quirguistão', false, true),
  ('KH', 'Camboya', 'Camboja', false, true),
  ('KI', 'Kiribati', 'Quiribati', false, true),
  ('KM', 'Comoras', 'Comores', false, true),
  ('KN', 'San Cristóbal y Nieves', 'São Cristóvão e Névis', false, true),
  ('KP', 'Corea del Norte', 'Coreia do Norte', false, true),
  ('KR', 'Corea del Sur', 'Coreia do Sul', false, true),
  ('KW', 'Kuwait', 'Kuwait', false, true),
  ('KY', 'Islas Caimán', 'Ilhas Cayman', false, true),
  ('KZ', 'Kazajistán', 'Cazaquistão', false, true),
  ('LA', 'Laos', 'Laos', false, true),
  ('LB', 'Líbano', 'Líbano', false, true),
  ('LC', 'Santa Lucía', 'Santa Lúcia', false, true),
  ('LI', 'Liechtenstein', 'Liechtenstein', false, true),
  ('LK', 'Sri Lanka', 'Sri Lanka', false, true),
  ('LR', 'Liberia', 'Libéria', false, true),
  ('LS', 'Lesoto', 'Lesoto', false, true),
  ('LT', 'Lituania', 'Lituânia', false, true),
  ('LU', 'Luxemburgo', 'Luxemburgo', false, true),
  ('LV', 'Letonia', 'Letônia', false, true),
  ('LY', 'Libia', 'Líbia', false, true),
  ('MA', 'Marruecos', 'Marrocos', false, true),
  ('MC', 'Mónaco', 'Mônaco', false, true),
  ('MD', 'Moldavia', 'Moldávia', false, true),
  ('ME', 'Montenegro', 'Montenegro', false, true),
  ('MF', 'San Martín', 'São Martinho', false, true),
  ('MG', 'Madagascar', 'Madagascar', false, true),
  ('MH', 'Islas Marshall', 'Ilhas Marshall', false, true),
  ('MK', 'Macedonia del Norte', 'Macedônia do Norte', false, true),
  ('ML', 'Mali', 'Mali', false, true),
  ('MM', 'Myanmar (Birmania)', 'Mianmar (Birmânia)', false, true),
  ('MN', 'Mongolia', 'Mongólia', false, true),
  ('MO', 'RAE de Macao (China)', 'Macau, RAE da China', false, true),
  ('MP', 'Islas Marianas del Norte', 'Ilhas Marianas do Norte', false, true),
  ('MQ', 'Martinica', 'Martinica', false, true),
  ('MR', 'Mauritania', 'Mauritânia', false, true),
  ('MS', 'Montserrat', 'Montserrat', false, true),
  ('MT', 'Malta', 'Malta', false, true),
  ('MU', 'Mauricio', 'Maurício', false, true),
  ('MV', 'Maldivas', 'Maldivas', false, true),
  ('MW', 'Malaui', 'Malaui', false, true),
  ('MX', 'México', 'México', false, true),
  ('MY', 'Malasia', 'Malásia', false, true),
  ('MZ', 'Mozambique', 'Moçambique', false, true),
  ('NA', 'Namibia', 'Namíbia', false, true),
  ('NC', 'Nueva Caledonia', 'Nova Caledônia', false, true),
  ('NE', 'Níger', 'Níger', false, true),
  ('NF', 'Isla Norfolk', 'Ilha Norfolk', false, true),
  ('NG', 'Nigeria', 'Nigéria', false, true),
  ('NI', 'Nicaragua', 'Nicarágua', false, true),
  ('NL', 'Países Bajos', 'Países Baixos', false, true),
  ('NO', 'Noruega', 'Noruega', false, true),
  ('NP', 'Nepal', 'Nepal', false, true),
  ('NR', 'Nauru', 'Nauru', false, true),
  ('NU', 'Niue', 'Niue', false, true),
  ('NZ', 'Nueva Zelanda', 'Nova Zelândia', false, true),
  ('OM', 'Omán', 'Omã', false, true),
  ('PA', 'Panamá', 'Panamá', false, true),
  ('PE', 'Perú', 'Peru', false, true),
  ('PF', 'Polinesia Francesa', 'Polinésia Francesa', false, true),
  ('PG', 'Papúa Nueva Guinea', 'Papua-Nova Guiné', false, true),
  ('PH', 'Filipinas', 'Filipinas', false, true),
  ('PK', 'Pakistán', 'Paquistão', false, true),
  ('PL', 'Polonia', 'Polônia', false, true),
  ('PM', 'San Pedro y Miquelón', 'São Pedro e Miquelão', false, true),
  ('PN', 'Islas Pitcairn', 'Ilhas Pitcairn', false, true),
  ('PR', 'Puerto Rico', 'Porto Rico', false, true),
  ('PS', 'Territorios Palestinos', 'Territórios palestinos', false, true),
  ('PT', 'Portugal', 'Portugal', false, true),
  ('PW', 'Palaos', 'Palau', false, true),
  ('PY', 'Paraguay', 'Paraguai', false, true),
  ('QA', 'Catar', 'Catar', false, true),
  ('RE', 'Reunión', 'Reunião', false, true),
  ('RO', 'Rumanía', 'Romênia', false, true),
  ('RS', 'Serbia', 'Sérvia', false, true),
  ('RU', 'Rusia', 'Rússia', false, true),
  ('RW', 'Ruanda', 'Ruanda', false, true),
  ('SA', 'Arabia Saudí', 'Arábia Saudita', false, true),
  ('SB', 'Islas Salomón', 'Ilhas Salomão', false, true),
  ('SC', 'Seychelles', 'Seicheles', false, true),
  ('SD', 'Sudán', 'Sudão', false, true),
  ('SE', 'Suecia', 'Suécia', false, true),
  ('SG', 'Singapur', 'Singapura', false, true),
  ('SH', 'Santa Elena', 'Santa Helena', false, true),
  ('SI', 'Eslovenia', 'Eslovênia', false, true),
  ('SJ', 'Svalbard y Jan Mayen', 'Svalbard e Jan Mayen', false, true),
  ('SK', 'Eslovaquia', 'Eslováquia', false, true),
  ('SL', 'Sierra Leona', 'Serra Leoa', false, true),
  ('SM', 'San Marino', 'San Marino', false, true),
  ('SN', 'Senegal', 'Senegal', false, true),
  ('SO', 'Somalia', 'Somália', false, true),
  ('SR', 'Surinam', 'Suriname', false, true),
  ('SS', 'Sudán del Sur', 'Sudão do Sul', false, true),
  ('ST', 'Santo Tomé y Príncipe', 'São Tomé e Príncipe', false, true),
  ('SV', 'El Salvador', 'El Salvador', false, true),
  ('SX', 'Sint Maarten', 'Sint Maarten', false, true),
  ('SY', 'Siria', 'Síria', false, true),
  ('SZ', 'Esuatini', 'Essuatíni', false, true),
  ('TC', 'Islas Turcas y Caicos', 'Ilhas Turcas e Caicos', false, true),
  ('TD', 'Chad', 'Chade', false, true),
  ('TF', 'Territorios Australes Franceses', 'Territórios Franceses do Sul', false, true),
  ('TG', 'Togo', 'Togo', false, true),
  ('TH', 'Tailandia', 'Tailândia', false, true),
  ('TJ', 'Tayikistán', 'Tadjiquistão', false, true),
  ('TK', 'Tokelau', 'Tokelau', false, true),
  ('TL', 'Timor-Leste', 'Timor-Leste', false, true),
  ('TM', 'Turkmenistán', 'Turcomenistão', false, true),
  ('TN', 'Túnez', 'Tunísia', false, true),
  ('TO', 'Tonga', 'Tonga', false, true),
  ('TR', 'Turquía', 'Turquia', false, true),
  ('TT', 'Trinidad y Tobago', 'Trinidad e Tobago', false, true),
  ('TV', 'Tuvalu', 'Tuvalu', false, true),
  ('TW', 'Taiwán', 'Taiwan', false, true),
  ('TZ', 'Tanzania', 'Tanzânia', false, true),
  ('UA', 'Ucrania', 'Ucrânia', false, true),
  ('UG', 'Uganda', 'Uganda', false, true),
  ('UM', 'Islas menores alejadas de EE. UU.', 'Ilhas Menores Distantes dos EUA', false, true),
  ('US', 'Estados Unidos', 'Estados Unidos', false, true),
  ('UY', 'Uruguay', 'Uruguai', false, true),
  ('UZ', 'Uzbekistán', 'Uzbequistão', false, true),
  ('VA', 'Ciudad del Vaticano', 'Cidade do Vaticano', false, true),
  ('VC', 'San Vicente y las Granadinas', 'São Vicente e Granadinas', false, true),
  ('VE', 'Venezuela', 'Venezuela', false, true),
  ('VG', 'Islas Vírgenes Británicas', 'Ilhas Virgens Britânicas', false, true),
  ('VI', 'Islas Vírgenes de EE. UU.', 'Ilhas Virgens Americanas', false, true),
  ('VN', 'Vietnam', 'Vietnã', false, true),
  ('VU', 'Vanuatu', 'Vanuatu', false, true),
  ('WF', 'Wallis y Futuna', 'Wallis e Futuna', false, true),
  ('WS', 'Samoa', 'Samoa', false, true),
  ('YE', 'Yemen', 'Iêmen', false, true),
  ('YT', 'Mayotte', 'Mayotte', false, true),
  ('ZA', 'Sudáfrica', 'África do Sul', false, true),
  ('ZM', 'Zambia', 'Zâmbia', false, true),
  ('ZW', 'Zimbabue', 'Zimbábue', false, true)
ON CONFLICT (code) DO UPDATE SET
  name_es = excluded.name_es,
  name_pt = excluded.name_pt,
  is_care_country = excluded.is_care_country,
  active = excluded.active;

ALTER TABLE public.iso_countries ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.iso_countries FROM PUBLIC, anon;
GRANT SELECT ON TABLE public.iso_countries TO authenticated, service_role;

DROP POLICY IF EXISTS "iso_countries_select_authenticated" ON public.iso_countries;
CREATE POLICY "iso_countries_select_authenticated"
  ON public.iso_countries
  FOR SELECT
  TO authenticated
  USING (active IS TRUE);

-- 2) Separate, strictly typed ISO 3166-1 alpha-2 country columns on public.profiles.
--    Never derives care_country from nationality/residence or vice versa.
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS nationality_country_code text REFERENCES public.iso_countries(code),
  ADD COLUMN IF NOT EXISTS residence_country_code text REFERENCES public.iso_countries(code);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.profiles'::regclass
      AND conname = 'profiles_nationality_country_code_iso_check'
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_nationality_country_code_iso_check
      CHECK (nationality_country_code IS NULL OR nationality_country_code ~ '^[A-Z]{2}$');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.profiles'::regclass
      AND conname = 'profiles_residence_country_code_iso_check'
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_residence_country_code_iso_check
      CHECK (residence_country_code IS NULL OR residence_country_code ~ '^[A-Z]{2}$');
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_profiles_nationality_country_code
  ON public.profiles (nationality_country_code)
  WHERE nationality_country_code IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_profiles_residence_country_code
  ON public.profiles (residence_country_code)
  WHERE residence_country_code IS NOT NULL;

-- 3) Touch updated_at and record zero-PII audit trail when country identity changes.
CREATE OR REPLACE FUNCTION app_private.touch_profile_country_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.nationality_country_code IS DISTINCT FROM OLD.nationality_country_code
     OR NEW.residence_country_code IS DISTINCT FROM OLD.residence_country_code THEN
    NEW.updated_at := clock_timestamp();
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION app_private.touch_profile_country_updated_at() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION app_private.touch_profile_country_updated_at() TO service_role;

DROP TRIGGER IF EXISTS trg_profiles_country_identity_updated_at ON public.profiles;
DROP TRIGGER IF EXISTS zzz_profiles_country_identity_updated_at ON public.profiles;
CREATE TRIGGER zzz_profiles_country_identity_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  WHEN (
    OLD.nationality_country_code IS DISTINCT FROM NEW.nationality_country_code
    OR OLD.residence_country_code IS DISTINCT FROM NEW.residence_country_code
  )
  EXECUTE FUNCTION app_private.touch_profile_country_updated_at();

CREATE OR REPLACE FUNCTION app_private.audit_profile_country_identity_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.audit_logs (
    user_id,
    action,
    resource_type,
    resource_id,
    metadata
  ) VALUES (
    NEW.user_id,
    'profile_country_identity_updated',
    'profile',
    NEW.user_id,
    jsonb_build_object(
      'old_nationality_country_code', OLD.nationality_country_code,
      'new_nationality_country_code', NEW.nationality_country_code,
      'old_residence_country_code', OLD.residence_country_code,
      'new_residence_country_code', NEW.residence_country_code
    )
  );
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION app_private.audit_profile_country_identity_change() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION app_private.audit_profile_country_identity_change() TO service_role;

DROP TRIGGER IF EXISTS trg_profiles_country_identity_audit ON public.profiles;
CREATE TRIGGER trg_profiles_country_identity_audit
  AFTER UPDATE ON public.profiles
  FOR EACH ROW
  WHEN (
    OLD.nationality_country_code IS DISTINCT FROM NEW.nationality_country_code
    OR OLD.residence_country_code IS DISTINCT FROM NEW.residence_country_code
  )
  EXECUTE FUNCTION app_private.audit_profile_country_identity_change();

-- 4) Read-only zero-PII aggregate qx report for identity country integrity.
CREATE OR REPLACE FUNCTION app_private.identity_country_contract_report()
RETURNS TABLE (
  total_profiles bigint,
  profiles_with_nationality bigint,
  profiles_missing_nationality bigint,
  profiles_with_residence bigint,
  profiles_missing_residence bigint,
  total_patients bigint,
  patients_with_care_country bigint,
  patients_missing_care_country bigint,
  patients_nationality_differs_care_country bigint,
  total_doctors bigint,
  doctors_with_care_country bigint,
  nationality_distribution jsonb,
  care_country_distribution jsonb
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT
    (SELECT count(*) FROM public.profiles) AS total_profiles,
    (SELECT count(*) FROM public.profiles WHERE nationality_country_code IS NOT NULL) AS profiles_with_nationality,
    (SELECT count(*) FROM public.profiles WHERE nationality_country_code IS NULL) AS profiles_missing_nationality,
    (SELECT count(*) FROM public.profiles WHERE residence_country_code IS NOT NULL) AS profiles_with_residence,
    (SELECT count(*) FROM public.profiles WHERE residence_country_code IS NULL) AS profiles_missing_residence,
    (SELECT count(*) FROM public.patients) AS total_patients,
    (SELECT count(*) FROM public.patients WHERE care_country IS NOT NULL) AS patients_with_care_country,
    (SELECT count(*) FROM public.patients WHERE care_country IS NULL) AS patients_missing_care_country,
    (
      SELECT count(*)
      FROM public.patients pat
      JOIN public.profiles pr ON pr.user_id = pat.user_id
      WHERE pr.nationality_country_code IS NOT NULL
        AND pat.care_country IS NOT NULL
        AND pr.nationality_country_code <> pat.care_country
    ) AS patients_nationality_differs_care_country,
    (SELECT count(*) FROM public.doctors) AS total_doctors,
    (SELECT count(*) FROM public.doctors WHERE care_country IS NOT NULL) AS doctors_with_care_country,
    COALESCE(
      (
        SELECT jsonb_object_agg(code_key, code_count)
        FROM (
          SELECT COALESCE(nationality_country_code, 'NULL') AS code_key, count(*) AS code_count
          FROM public.profiles
          GROUP BY 1
        ) s
      ),
      '{}'::jsonb
    ) AS nationality_distribution,
    COALESCE(
      (
        SELECT jsonb_object_agg(care_key, care_count)
        FROM (
          SELECT COALESCE(care_country, 'NULL') AS care_key, count(*) AS care_count
          FROM public.patients
          GROUP BY 1
        ) s
      ),
      '{}'::jsonb
    ) AS care_country_distribution;
$$;

REVOKE ALL ON FUNCTION app_private.identity_country_contract_report() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION app_private.identity_country_contract_report() TO service_role;

COMMIT;
