import { defineConfig } from '@playwright/test';
import { aplicarAmbienteNoProcesso } from './ambientes.js';

// Ambiente escolhido no Roteiro (URL e login). No terminal vale o mesmo, e TESTE_URL=... sobrepõe.
aplicarAmbienteNoProcesso(process.env);

const aoVivo = process.env.PW_VER === '1';

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 60000,
  expect: {
    timeout: 5000,
  },
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  // Uma segunda tentativa automática absorve lentidão e instabilidade pontual do sistema.
  // Ao ver o teste rodando (modo visual) não repete, para o QA acompanhar o erro de primeira.
  retries: aoVivo ? 0 : Number(process.env.PW_RETRIES ?? 1),
  reporter: 'list',
  use: {
    // Os testes abrem '/login', '/painel'... e o Playwright completa com a URL do ambiente.
    baseURL: process.env.TESTE_URL || undefined,
    // Idioma do navegador de teste. A gravação usa o idioma do seu Windows (pt-BR); sem isso o teste
    // abria em inglês e sites que traduzem a tela ("Endereço de e-mail" vs "Email") não achavam o campo.
    locale: process.env.TESTE_IDIOMA || 'pt-BR',
    // Esperas mais pacientes por clique/preenchimento e por carregamento de página.
    actionTimeout: 15000,
    navigationTimeout: 30000,
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
    video: 'retain-on-failure',
    launchOptions: aoVivo ? { slowMo: 700 } : undefined,
  },
});
