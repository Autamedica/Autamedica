import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  WIDGET_DEFAULT_LIMIT,
  WIDGET_EMBED_PAGE_PATH,
  WIDGET_IFRAME_PATH,
  WIDGET_IFRAME_SANDBOX,
  WIDGET_LOGO_PATH,
  WIDGET_MAX_LIMIT,
  WIDGET_MIN_LIMIT,
  WIDGET_RESIZE_MESSAGE_TYPE,
  WIDGET_SCRIPT_PATH,
  buildWidgetAttributionUrl,
  buildWidgetEmbedPageStructuredData,
  buildWidgetIframeSnippet,
  buildWidgetIframeUrl,
  buildWidgetIngredientUrl,
  buildWidgetInteractionUrl,
  buildWidgetLoaderScript,
  buildWidgetScriptHeaders,
  buildWidgetScriptSnippet,
  escapeHtmlAttribute,
  getWidgetCopy,
  normalizeEmbedOriginHost,
  normalizeWidgetLocale,
  parseWidgetQueryParams,
  resolveWidgetEmbedHost,
  sanitizeWidgetId,
  toSafeWidgetUtmContent,
} from '../vademecum-widget';

describe('vademecum-widget (#1369)', () => {
  it('normalizes ES/PT locales cleanly and provides complete ES and PT UI copy', () => {
    expect(normalizeWidgetLocale('es')).toBe('es');
    expect(normalizeWidgetLocale('es-AR')).toBe('es');
    expect(normalizeWidgetLocale('pt')).toBe('pt');
    expect(normalizeWidgetLocale('pt-BR')).toBe('pt');
    expect(normalizeWidgetLocale('PT_BR')).toBe('pt');
    expect(normalizeWidgetLocale('fr')).toBe('es');
    expect(normalizeWidgetLocale(null)).toBe('es');

    const esCopy = getWidgetCopy('es');
    const ptCopy = getWidgetCopy('pt');
    expect(esCopy.htmlLang).toBe('es-AR');
    expect(ptCopy.htmlLang).toBe('pt-BR');
    expect(esCopy.curatedLanguageNote).toBeNull();
    expect(ptCopy.curatedLanguageNote).toContain('Goodman & Gilman');
    expect(esCopy.privacyBadge).toContain('Sin datos de pacientes');
    expect(ptCopy.privacyBadge).toContain('Sem dados de pacientes');
  });

  it('sanitizes installation origin host without storing paths, queries, credentials, or IP literals', () => {
    expect(normalizeEmbedOriginHost('https://www.ClinicaEjemplo.com.ar/blog/post?patient=123#top')).toBe(
      'clinicaejemplo.com.ar',
    );
    expect(normalizeEmbedOriginHost('https://user:pass@farmacia.edu.br:8443/checker')).toBe(
      'farmacia.edu.br',
    );
    expect(normalizeEmbedOriginHost('http://localhost:3000/test')).toBe('localhost');
    expect(normalizeEmbedOriginHost('https://192.168.1.20/internal')).toBe('direct');
    expect(normalizeEmbedOriginHost('203.0.113.42')).toBe('direct');
    expect(normalizeEmbedOriginHost('javascript:alert(1)')).toBe('direct');
    expect(normalizeEmbedOriginHost('')).toBe('direct');

    expect(
      resolveWidgetEmbedHost('https://facultad.uba.ar/farmacologia', 'spoofed.example'),
    ).toBe('facultad.uba.ar');
    expect(resolveWidgetEmbedHost(null, 'blogmedico.com.br')).toBe('blogmedico.com.br');
    expect(resolveWidgetEmbedHost(null, null)).toBe('direct');
  });

  it('formats utm_content strictly compatible with GrowthAttribution safeUtm regex', () => {
    const safeUtmPattern = /^[a-z0-9][a-z0-9_-]{0,63}$/i;
    for (const sample of ['clinicaejemplo.com.ar', 'localhost', '', '192.168.0.1', 'a.b.c.d.example.org']) {
      const token = toSafeWidgetUtmContent(sample);
      expect(token).toMatch(safeUtmPattern);
    }
    expect(toSafeWidgetUtmContent('clinica.com.ar')).toBe('clinica_com_ar');
  });

  it('parses widget query parameters safely with clamping and strict allowlists', () => {
    const parsed = parseWidgetQueryParams(
      new URLSearchParams('lang=pt-BR&q=ibuprofeno&severity=major_action_required&target_type=drug&limit=99&wid=amw_1_abc'),
      { refererHeader: 'https://hospital.org.br/artigo' },
    );

    expect(parsed).toEqual({
      locale: 'pt',
      search: 'ibuprofeno',
      severity: 'major_action_required',
      targetType: 'drug',
      limit: WIDGET_MAX_LIMIT,
      sourceHost: 'hospital.org.br',
      widgetId: 'amw_1_abc',
    });

    const invalid = parseWidgetQueryParams(
      new URLSearchParams('severity=critical&target_type=patient&limit=1&wid=<script>'),
      { acceptLanguageHeader: 'es-AR,es;q=0.9' },
    );
    expect(invalid.locale).toBe('es');
    expect(invalid.severity).toBe('');
    expect(invalid.targetType).toBe('');
    expect(invalid.limit).toBe(WIDGET_MIN_LIMIT);
    expect(invalid.widgetId).toBe('');

    const defaults = parseWidgetQueryParams(new URLSearchParams());
    expect(defaults.limit).toBe(WIDGET_DEFAULT_LIMIT);
    expect(sanitizeWidgetId('valid-id_42')).toBe('valid-id_42');
    expect(sanitizeWidgetId('bad id!')).toBe('');
  });

  it('builds attribution URLs to canonical interaction sheets and active ingredients', () => {
    const sheetUrl = buildWidgetInteractionUrl('etanol-y-metoprolol', 'clinica.com.ar');
    expect(sheetUrl).toBe(
      'https://www.autamedica.com/vademecum/interacciones/etanol-y-metoprolol?utm_source=vademecum_widget&utm_medium=embed&utm_campaign=interactions_checker&utm_content=clinica_com_ar',
    );

    const drugUrl = buildWidgetIngredientUrl('Ibuprofeno', {
      targetType: 'drug',
      embedHost: 'farmacia.com.br',
    });
    expect(drugUrl).toContain('https://www.autamedica.com/vademecum?q=Ibuprofeno');
    expect(drugUrl).toContain('utm_source=vademecum_widget');
    expect(drugUrl).toContain('utm_content=farmacia_com_br');
    expect(drugUrl).not.toContain('tipo=family');

    const familyUrl = buildWidgetIngredientUrl('AINEs', {
      targetType: 'family',
      embedHost: 'facultad.edu.ar',
    });
    expect(familyUrl).toContain('tipo=family');
    expect(familyUrl).toContain('utm_content=facultad_edu_ar');

    expect(buildWidgetAttributionUrl(WIDGET_EMBED_PAGE_PATH)).toContain(
      'https://www.autamedica.com/vademecum/embeber?utm_source=vademecum_widget',
    );
  });

  it('generates safe escaped script and iframe snippets with sandbox, referrerpolicy, and attribution', () => {
    expect(escapeHtmlAttribute('a"b\'c<d>&e')).toBe('a&quot;b&#39;c&lt;d&gt;&amp;e');

    const scriptSnippet = buildWidgetScriptSnippet({
      locale: 'pt',
      source: 'clinica.com.br',
      query: 'warfarina',
      severity: 'contraindicated',
      limit: 5,
    });
    expect(scriptSnippet).toContain('data-autamedica-widget="interactions"');
    expect(scriptSnippet).toContain('data-lang="pt"');
    expect(scriptSnippet).toContain('data-source="clinica.com.br"');
    expect(scriptSnippet).toContain(`src="https://www.autamedica.com${WIDGET_SCRIPT_PATH}"`);
    expect(scriptSnippet).toContain('<noscript><a href="https://www.autamedica.com/vademecum?');

    const iframeUrl = buildWidgetIframeUrl({ locale: 'es', source: 'blog.com.ar', limit: 12 });
    expect(iframeUrl).toBe(
      `https://www.autamedica.com${WIDGET_IFRAME_PATH}?lang=es&limit=12&source=blog.com.ar`,
    );

    const iframeSnippet = buildWidgetIframeSnippet({ locale: 'es', source: 'blog.com.ar' });
    expect(iframeSnippet).toContain(`sandbox="${WIDGET_IFRAME_SANDBOX}"`);
    expect(iframeSnippet).toContain('referrerpolicy="strict-origin-when-cross-origin"');
    expect(iframeSnippet).toContain('loading="lazy"');
    expect(iframeSnippet).toContain('https://www.autamedica.com/vademecum?utm_source=vademecum_widget');
    expect(iframeSnippet).not.toContain('allow-top-navigation');
  });

  it('emits hardened embed loader JS with strict origin verification, sandbox, and CORP headers', () => {
    const js = buildWidgetLoaderScript('https://www.autamedica.com');
    expect(js).toContain(`var MSG_TYPE = "${WIDGET_RESIZE_MESSAGE_TYPE}"`);
    expect(js).toContain('if (event.origin !== WIDGET_ORIGIN) return;');
    expect(js).toContain('event.source !== iframe.contentWindow');
    expect(js).toContain("iframe.referrerPolicy = 'strict-origin-when-cross-origin'");
    expect(js).toContain("iframe.setAttribute('sandbox', SANDBOX)");
    expect(js).not.toContain('document.cookie');
    expect(js).not.toContain('localStorage');

    const headers = buildWidgetScriptHeaders();
    expect(headers.get('Content-Type')).toBe('application/javascript; charset=utf-8');
    expect(headers.get('Cross-Origin-Resource-Policy')).toBe('cross-origin');
    expect(headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(headers.get('X-Robots-Tag')).toBe('noindex');
  });

  it('builds WebApplication + MedicalWebPage JSON-LD without aggregateRating or MedicalOrganization', () => {
    const schema = buildWidgetEmbedPageStructuredData(
      {
        total_published_interactions: 489,
        validated_interactions_count: 11,
        interactions_with_disagreement_count: 0,
        total_active_validations: 11,
        active_validators_count: 2,
        featured_validators_limit: 20,
        last_activity_at: '2026-12-26T12:00:00Z',
        by_severity: {},
      },
      `https://www.autamedica.com${WIDGET_EMBED_PAGE_PATH}`,
    );
    const serialized = JSON.stringify(schema);
    expect(serialized).toContain('"@type":"WebApplication"');
    expect(serialized).toContain('"@type":"MedicalWebPage"');
    expect(serialized).toContain('489 interacciones medicamentosas publicadas');
    expect(serialized).toContain('https://creativecommons.org/licenses/by/4.0/');
    expect(serialized).not.toContain('aggregateRating');
    expect(serialized).not.toContain('MedicalOrganization');
    expect(serialized).not.toContain('MedicalBusiness');
  });

  it('enforces brand palette, exact existing logo, reduced-motion, and zero invasive tracking in widget surfaces', () => {
    const testDir = path.dirname(fileURLToPath(import.meta.url));
    const webSrc = path.resolve(testDir, '../..');
    const widgetPages = [
      'pages/vademecum/widget.astro',
      'pages/vademecum/embeber.astro',
    ];
    const forbiddenDesignPatterns = [
      /\bamber-\d{2,3}\b/,
      /\bcyan-\d{2,3}\b/,
      /\bemerald-\d{2,3}\b/,
      /\bteal-\d{2,3}\b/,
      /\bnavy\b/i,
      /\bbg-gradient-to-/,
      /\bbackdrop-blur/,
      /--shadow-glow/,
      /bg-(?:\[var\(--au-accent\)\]|\[#0ea5e9\]|sky-500)[^\n"']*text-white/i,
    ];

    for (const relPath of widgetPages) {
      const source = readFileSync(path.join(webSrc, relPath), 'utf8');
      for (const pattern of forbiddenDesignPatterns) {
        expect(source, `${relPath} must not contain ${pattern.source}`).not.toMatch(pattern);
      }
      expect(source, `${relPath} must use existing brand logo constant`).toContain('WIDGET_LOGO_PATH');
      expect(source, `${relPath} must respect prefers-reduced-motion`).toContain('prefers-reduced-motion: reduce');
      expect(source, `${relPath} must use design system focus rings`).toContain('au-focus-ring');
      expect(source, `${relPath} must use design system interactive classes`).toContain('au-interactive');
    }

    expect(WIDGET_LOGO_PATH).toBe('/logo_bioceramic.jpg');

    const widgetSource = readFileSync(path.join(webSrc, 'pages/vademecum/widget.astro'), 'utf8');
    expect(widgetSource).not.toContain('Layout.astro');
    expect(widgetSource).not.toContain('GoogleTag');
    expect(widgetSource).not.toContain('GrowthAttribution');
    expect(widgetSource).toContain('<SentryBootstrap layout="standalone" role="anonymous" />');
    expect(widgetSource).not.toContain('document.cookie');
    expect(widgetSource).not.toContain('localStorage');
    expect(widgetSource).not.toContain('innerHTML');
    expect(widgetSource).toContain("credentials: 'omit'");
    expect(widgetSource).toContain('fetchPublicVademecumList');
  });
});
