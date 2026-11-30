// Regras do negócio, usadas pela tela (navegador) e pela API (Worker).
// Mudou um limite, um óleo ou um produto? Mude aqui e as duas pontas acompanham.

export const DEPARTAMENTOS = {
  Eixos: { nome: 'Usinagem de Eixos', secoes: ['Usinagem_de_Eixos'] },
  Fundidos: { nome: 'Usinagem de Fundidos', secoes: ['Usinagem_de_Fundidos_I', 'Usinagem_de_Fundidos_II'] },
};

// Nome curto de cada seção (Fundidos se divide em I e II)
export const SECOES = { Usinagem_de_Eixos: 'Eixos', Usinagem_de_Fundidos_I: 'Fundidos I', Usinagem_de_Fundidos_II: 'Fundidos II' };

export const TURNOS = ['1° Turno', '2° Turno', '3° Turno', 'Turno Normal'];

// Os óleos (grupos do menu) ficam no banco: o admin cria e edita em Admin › Grupos.

// Produtos da Central de Fluidos e as descrições de cada departamento.
export const PRODUTOS_CF = {
  'Filtro (m)': { un: 'm', Eixos: ['Interfiltros', 'Argetex', 'Tecfibra', 'Fibertex'], Fundidos: ['Tech-Woven', 'Argetex', 'Tecfibra'] },
  'Água (m³)': { un: 'm³', Eixos: ['Água'], Fundidos: ['Água'] },
  'Anticorrosivo (L)': { un: 'L', Eixos: ['Aktiv 28'], Fundidos: ['Additive M'] },
  'Anti-séptico (L)': { un: 'L', Eixos: ['A18'], Fundidos: ['A18'] },
  'Óleo de corte (L)': { un: 'L', Eixos: ['Ecocool SYN 6002'], Fundidos: ['Microcut 510 FW', 'Ecocool SYN 6002'] },
};

// Limites da Central de Fluidos
export const CF_PH = [0, 14];
export const CF_CONC = [0, 10];
export const PH = [0, 14];

export const descricoesCF = (dep) => Object.values(PRODUTOS_CF).flatMap((p) => p[dep] || []);
