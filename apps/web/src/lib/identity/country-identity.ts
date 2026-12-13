import { z } from 'zod';

export interface IsoCountrySpec {
  readonly code: string;
  readonly nameEs: string;
  readonly namePt: string;
  readonly isCareCountry: boolean;
}

export const ISO_COUNTRIES: readonly IsoCountrySpec[] = [
  { code: 'AD', nameEs: 'Andorra', namePt: 'Andorra', isCareCountry: false },
  { code: 'AE', nameEs: 'Emiratos Árabes Unidos', namePt: 'Emirados Árabes Unidos', isCareCountry: false },
  { code: 'AF', nameEs: 'Afganistán', namePt: 'Afeganistão', isCareCountry: false },
  { code: 'AG', nameEs: 'Antigua y Barbuda', namePt: 'Antígua e Barbuda', isCareCountry: false },
  { code: 'AI', nameEs: 'Anguila', namePt: 'Anguila', isCareCountry: false },
  { code: 'AL', nameEs: 'Albania', namePt: 'Albânia', isCareCountry: false },
  { code: 'AM', nameEs: 'Armenia', namePt: 'Armênia', isCareCountry: false },
  { code: 'AO', nameEs: 'Angola', namePt: 'Angola', isCareCountry: false },
  { code: 'AQ', nameEs: 'Antártida', namePt: 'Antártida', isCareCountry: false },
  { code: 'AR', nameEs: 'Argentina', namePt: 'Argentina', isCareCountry: true },
  { code: 'AS', nameEs: 'Samoa Americana', namePt: 'Samoa Americana', isCareCountry: false },
  { code: 'AT', nameEs: 'Austria', namePt: 'Áustria', isCareCountry: false },
  { code: 'AU', nameEs: 'Australia', namePt: 'Austrália', isCareCountry: false },
  { code: 'AW', nameEs: 'Aruba', namePt: 'Aruba', isCareCountry: false },
  { code: 'AX', nameEs: 'Islas Aland', namePt: 'Ilhas Aland', isCareCountry: false },
  { code: 'AZ', nameEs: 'Azerbaiyán', namePt: 'Azerbaijão', isCareCountry: false },
  { code: 'BA', nameEs: 'Bosnia y Herzegovina', namePt: 'Bósnia e Herzegovina', isCareCountry: false },
  { code: 'BB', nameEs: 'Barbados', namePt: 'Barbados', isCareCountry: false },
  { code: 'BD', nameEs: 'Bangladés', namePt: 'Bangladesh', isCareCountry: false },
  { code: 'BE', nameEs: 'Bélgica', namePt: 'Bélgica', isCareCountry: false },
  { code: 'BF', nameEs: 'Burkina Faso', namePt: 'Burquina Faso', isCareCountry: false },
  { code: 'BG', nameEs: 'Bulgaria', namePt: 'Bulgária', isCareCountry: false },
  { code: 'BH', nameEs: 'Baréin', namePt: 'Barein', isCareCountry: false },
  { code: 'BI', nameEs: 'Burundi', namePt: 'Burundi', isCareCountry: false },
  { code: 'BJ', nameEs: 'Benín', namePt: 'Benin', isCareCountry: false },
  { code: 'BL', nameEs: 'San Bartolomé', namePt: 'São Bartolomeu', isCareCountry: false },
  { code: 'BM', nameEs: 'Bermudas', namePt: 'Bermudas', isCareCountry: false },
  { code: 'BN', nameEs: 'Brunéi', namePt: 'Brunei', isCareCountry: false },
  { code: 'BO', nameEs: 'Bolivia', namePt: 'Bolívia', isCareCountry: false },
  { code: 'BQ', nameEs: 'Caribe neerlandés', namePt: 'Países Baixos Caribenhos', isCareCountry: false },
  { code: 'BR', nameEs: 'Brasil', namePt: 'Brasil', isCareCountry: true },
  { code: 'BS', nameEs: 'Bahamas', namePt: 'Bahamas', isCareCountry: false },
  { code: 'BT', nameEs: 'Bután', namePt: 'Butão', isCareCountry: false },
  { code: 'BV', nameEs: 'Isla Bouvet', namePt: 'Ilha Bouvet', isCareCountry: false },
  { code: 'BW', nameEs: 'Botsuana', namePt: 'Botsuana', isCareCountry: false },
  { code: 'BY', nameEs: 'Bielorrusia', namePt: 'Bielorrússia', isCareCountry: false },
  { code: 'BZ', nameEs: 'Belice', namePt: 'Belize', isCareCountry: false },
  { code: 'CA', nameEs: 'Canadá', namePt: 'Canadá', isCareCountry: false },
  { code: 'CC', nameEs: 'Islas Cocos', namePt: 'Ilhas Cocos (Keeling)', isCareCountry: false },
  { code: 'CD', nameEs: 'República Democrática del Congo', namePt: 'Congo - Kinshasa', isCareCountry: false },
  { code: 'CF', nameEs: 'República Centroafricana', namePt: 'República Centro-Africana', isCareCountry: false },
  { code: 'CG', nameEs: 'Congo', namePt: 'República do Congo', isCareCountry: false },
  { code: 'CH', nameEs: 'Suiza', namePt: 'Suíça', isCareCountry: false },
  { code: 'CI', nameEs: 'Côte d’Ivoire', namePt: 'Costa do Marfim', isCareCountry: false },
  { code: 'CK', nameEs: 'Islas Cook', namePt: 'Ilhas Cook', isCareCountry: false },
  { code: 'CL', nameEs: 'Chile', namePt: 'Chile', isCareCountry: false },
  { code: 'CM', nameEs: 'Camerún', namePt: 'Camarões', isCareCountry: false },
  { code: 'CN', nameEs: 'China', namePt: 'China', isCareCountry: false },
  { code: 'CO', nameEs: 'Colombia', namePt: 'Colômbia', isCareCountry: false },
  { code: 'CR', nameEs: 'Costa Rica', namePt: 'Costa Rica', isCareCountry: false },
  { code: 'CU', nameEs: 'Cuba', namePt: 'Cuba', isCareCountry: false },
  { code: 'CV', nameEs: 'Cabo Verde', namePt: 'Cabo Verde', isCareCountry: false },
  { code: 'CW', nameEs: 'Curazao', namePt: 'Curaçao', isCareCountry: false },
  { code: 'CX', nameEs: 'Isla de Navidad', namePt: 'Ilha Christmas', isCareCountry: false },
  { code: 'CY', nameEs: 'Chipre', namePt: 'Chipre', isCareCountry: false },
  { code: 'CZ', nameEs: 'Chequia', namePt: 'Tchéquia', isCareCountry: false },
  { code: 'DE', nameEs: 'Alemania', namePt: 'Alemanha', isCareCountry: false },
  { code: 'DJ', nameEs: 'Yibuti', namePt: 'Djibuti', isCareCountry: false },
  { code: 'DK', nameEs: 'Dinamarca', namePt: 'Dinamarca', isCareCountry: false },
  { code: 'DM', nameEs: 'Dominica', namePt: 'Dominica', isCareCountry: false },
  { code: 'DO', nameEs: 'República Dominicana', namePt: 'República Dominicana', isCareCountry: false },
  { code: 'DZ', nameEs: 'Argelia', namePt: 'Argélia', isCareCountry: false },
  { code: 'EC', nameEs: 'Ecuador', namePt: 'Equador', isCareCountry: false },
  { code: 'EE', nameEs: 'Estonia', namePt: 'Estônia', isCareCountry: false },
  { code: 'EG', nameEs: 'Egipto', namePt: 'Egito', isCareCountry: false },
  { code: 'EH', nameEs: 'Sáhara Occidental', namePt: 'Saara Ocidental', isCareCountry: false },
  { code: 'ER', nameEs: 'Eritrea', namePt: 'Eritreia', isCareCountry: false },
  { code: 'ES', nameEs: 'España', namePt: 'Espanha', isCareCountry: false },
  { code: 'ET', nameEs: 'Etiopía', namePt: 'Etiópia', isCareCountry: false },
  { code: 'FI', nameEs: 'Finlandia', namePt: 'Finlândia', isCareCountry: false },
  { code: 'FJ', nameEs: 'Fiyi', namePt: 'Fiji', isCareCountry: false },
  { code: 'FK', nameEs: 'Islas Malvinas', namePt: 'Ilhas Malvinas', isCareCountry: false },
  { code: 'FM', nameEs: 'Micronesia', namePt: 'Micronésia', isCareCountry: false },
  { code: 'FO', nameEs: 'Islas Feroe', namePt: 'Ilhas Faroé', isCareCountry: false },
  { code: 'FR', nameEs: 'Francia', namePt: 'França', isCareCountry: false },
  { code: 'GA', nameEs: 'Gabón', namePt: 'Gabão', isCareCountry: false },
  { code: 'GB', nameEs: 'Reino Unido', namePt: 'Reino Unido', isCareCountry: false },
  { code: 'GD', nameEs: 'Granada', namePt: 'Granada', isCareCountry: false },
  { code: 'GE', nameEs: 'Georgia', namePt: 'Geórgia', isCareCountry: false },
  { code: 'GF', nameEs: 'Guayana Francesa', namePt: 'Guiana Francesa', isCareCountry: false },
  { code: 'GG', nameEs: 'Guernesey', namePt: 'Guernsey', isCareCountry: false },
  { code: 'GH', nameEs: 'Ghana', namePt: 'Gana', isCareCountry: false },
  { code: 'GI', nameEs: 'Gibraltar', namePt: 'Gibraltar', isCareCountry: false },
  { code: 'GL', nameEs: 'Groenlandia', namePt: 'Groenlândia', isCareCountry: false },
  { code: 'GM', nameEs: 'Gambia', namePt: 'Gâmbia', isCareCountry: false },
  { code: 'GN', nameEs: 'Guinea', namePt: 'Guiné', isCareCountry: false },
  { code: 'GP', nameEs: 'Guadalupe', namePt: 'Guadalupe', isCareCountry: false },
  { code: 'GQ', nameEs: 'Guinea Ecuatorial', namePt: 'Guiné Equatorial', isCareCountry: false },
  { code: 'GR', nameEs: 'Grecia', namePt: 'Grécia', isCareCountry: false },
  { code: 'GS', nameEs: 'Islas Georgia del Sur y Sandwich del Sur', namePt: 'Ilhas Geórgia do Sul e Sandwich do Sul', isCareCountry: false },
  { code: 'GT', nameEs: 'Guatemala', namePt: 'Guatemala', isCareCountry: false },
  { code: 'GU', nameEs: 'Guam', namePt: 'Guam', isCareCountry: false },
  { code: 'GW', nameEs: 'Guinea-Bisáu', namePt: 'Guiné-Bissau', isCareCountry: false },
  { code: 'GY', nameEs: 'Guyana', namePt: 'Guiana', isCareCountry: false },
  { code: 'HK', nameEs: 'RAE de Hong Kong (China)', namePt: 'Hong Kong, RAE da China', isCareCountry: false },
  { code: 'HM', nameEs: 'Islas Heard y McDonald', namePt: 'Ilhas Heard e McDonald', isCareCountry: false },
  { code: 'HN', nameEs: 'Honduras', namePt: 'Honduras', isCareCountry: false },
  { code: 'HR', nameEs: 'Croacia', namePt: 'Croácia', isCareCountry: false },
  { code: 'HT', nameEs: 'Haití', namePt: 'Haiti', isCareCountry: false },
  { code: 'HU', nameEs: 'Hungría', namePt: 'Hungria', isCareCountry: false },
  { code: 'ID', nameEs: 'Indonesia', namePt: 'Indonésia', isCareCountry: false },
  { code: 'IE', nameEs: 'Irlanda', namePt: 'Irlanda', isCareCountry: false },
  { code: 'IL', nameEs: 'Israel', namePt: 'Israel', isCareCountry: false },
  { code: 'IM', nameEs: 'Isla de Man', namePt: 'Ilha de Man', isCareCountry: false },
  { code: 'IN', nameEs: 'India', namePt: 'Índia', isCareCountry: false },
  { code: 'IO', nameEs: 'Territorio Británico del Océano Índico', namePt: 'Território Britânico do Oceano Índico', isCareCountry: false },
  { code: 'IQ', nameEs: 'Irak', namePt: 'Iraque', isCareCountry: false },
  { code: 'IR', nameEs: 'Irán', namePt: 'Irã', isCareCountry: false },
  { code: 'IS', nameEs: 'Islandia', namePt: 'Islândia', isCareCountry: false },
  { code: 'IT', nameEs: 'Italia', namePt: 'Itália', isCareCountry: false },
  { code: 'JE', nameEs: 'Jersey', namePt: 'Jersey', isCareCountry: false },
  { code: 'JM', nameEs: 'Jamaica', namePt: 'Jamaica', isCareCountry: false },
  { code: 'JO', nameEs: 'Jordania', namePt: 'Jordânia', isCareCountry: false },
  { code: 'JP', nameEs: 'Japón', namePt: 'Japão', isCareCountry: false },
  { code: 'KE', nameEs: 'Kenia', namePt: 'Quênia', isCareCountry: false },
  { code: 'KG', nameEs: 'Kirguistán', namePt: 'Quirguistão', isCareCountry: false },
  { code: 'KH', nameEs: 'Camboya', namePt: 'Camboja', isCareCountry: false },
  { code: 'KI', nameEs: 'Kiribati', namePt: 'Quiribati', isCareCountry: false },
  { code: 'KM', nameEs: 'Comoras', namePt: 'Comores', isCareCountry: false },
  { code: 'KN', nameEs: 'San Cristóbal y Nieves', namePt: 'São Cristóvão e Névis', isCareCountry: false },
  { code: 'KP', nameEs: 'Corea del Norte', namePt: 'Coreia do Norte', isCareCountry: false },
  { code: 'KR', nameEs: 'Corea del Sur', namePt: 'Coreia do Sul', isCareCountry: false },
  { code: 'KW', nameEs: 'Kuwait', namePt: 'Kuwait', isCareCountry: false },
  { code: 'KY', nameEs: 'Islas Caimán', namePt: 'Ilhas Cayman', isCareCountry: false },
  { code: 'KZ', nameEs: 'Kazajistán', namePt: 'Cazaquistão', isCareCountry: false },
  { code: 'LA', nameEs: 'Laos', namePt: 'Laos', isCareCountry: false },
  { code: 'LB', nameEs: 'Líbano', namePt: 'Líbano', isCareCountry: false },
  { code: 'LC', nameEs: 'Santa Lucía', namePt: 'Santa Lúcia', isCareCountry: false },
  { code: 'LI', nameEs: 'Liechtenstein', namePt: 'Liechtenstein', isCareCountry: false },
  { code: 'LK', nameEs: 'Sri Lanka', namePt: 'Sri Lanka', isCareCountry: false },
  { code: 'LR', nameEs: 'Liberia', namePt: 'Libéria', isCareCountry: false },
  { code: 'LS', nameEs: 'Lesoto', namePt: 'Lesoto', isCareCountry: false },
  { code: 'LT', nameEs: 'Lituania', namePt: 'Lituânia', isCareCountry: false },
  { code: 'LU', nameEs: 'Luxemburgo', namePt: 'Luxemburgo', isCareCountry: false },
  { code: 'LV', nameEs: 'Letonia', namePt: 'Letônia', isCareCountry: false },
  { code: 'LY', nameEs: 'Libia', namePt: 'Líbia', isCareCountry: false },
  { code: 'MA', nameEs: 'Marruecos', namePt: 'Marrocos', isCareCountry: false },
  { code: 'MC', nameEs: 'Mónaco', namePt: 'Mônaco', isCareCountry: false },
  { code: 'MD', nameEs: 'Moldavia', namePt: 'Moldávia', isCareCountry: false },
  { code: 'ME', nameEs: 'Montenegro', namePt: 'Montenegro', isCareCountry: false },
  { code: 'MF', nameEs: 'San Martín', namePt: 'São Martinho', isCareCountry: false },
  { code: 'MG', nameEs: 'Madagascar', namePt: 'Madagascar', isCareCountry: false },
  { code: 'MH', nameEs: 'Islas Marshall', namePt: 'Ilhas Marshall', isCareCountry: false },
  { code: 'MK', nameEs: 'Macedonia del Norte', namePt: 'Macedônia do Norte', isCareCountry: false },
  { code: 'ML', nameEs: 'Mali', namePt: 'Mali', isCareCountry: false },
  { code: 'MM', nameEs: 'Myanmar (Birmania)', namePt: 'Mianmar (Birmânia)', isCareCountry: false },
  { code: 'MN', nameEs: 'Mongolia', namePt: 'Mongólia', isCareCountry: false },
  { code: 'MO', nameEs: 'RAE de Macao (China)', namePt: 'Macau, RAE da China', isCareCountry: false },
  { code: 'MP', nameEs: 'Islas Marianas del Norte', namePt: 'Ilhas Marianas do Norte', isCareCountry: false },
  { code: 'MQ', nameEs: 'Martinica', namePt: 'Martinica', isCareCountry: false },
  { code: 'MR', nameEs: 'Mauritania', namePt: 'Mauritânia', isCareCountry: false },
  { code: 'MS', nameEs: 'Montserrat', namePt: 'Montserrat', isCareCountry: false },
  { code: 'MT', nameEs: 'Malta', namePt: 'Malta', isCareCountry: false },
  { code: 'MU', nameEs: 'Mauricio', namePt: 'Maurício', isCareCountry: false },
  { code: 'MV', nameEs: 'Maldivas', namePt: 'Maldivas', isCareCountry: false },
  { code: 'MW', nameEs: 'Malaui', namePt: 'Malaui', isCareCountry: false },
  { code: 'MX', nameEs: 'México', namePt: 'México', isCareCountry: false },
  { code: 'MY', nameEs: 'Malasia', namePt: 'Malásia', isCareCountry: false },
  { code: 'MZ', nameEs: 'Mozambique', namePt: 'Moçambique', isCareCountry: false },
  { code: 'NA', nameEs: 'Namibia', namePt: 'Namíbia', isCareCountry: false },
  { code: 'NC', nameEs: 'Nueva Caledonia', namePt: 'Nova Caledônia', isCareCountry: false },
  { code: 'NE', nameEs: 'Níger', namePt: 'Níger', isCareCountry: false },
  { code: 'NF', nameEs: 'Isla Norfolk', namePt: 'Ilha Norfolk', isCareCountry: false },
  { code: 'NG', nameEs: 'Nigeria', namePt: 'Nigéria', isCareCountry: false },
  { code: 'NI', nameEs: 'Nicaragua', namePt: 'Nicarágua', isCareCountry: false },
  { code: 'NL', nameEs: 'Países Bajos', namePt: 'Países Baixos', isCareCountry: false },
  { code: 'NO', nameEs: 'Noruega', namePt: 'Noruega', isCareCountry: false },
  { code: 'NP', nameEs: 'Nepal', namePt: 'Nepal', isCareCountry: false },
  { code: 'NR', nameEs: 'Nauru', namePt: 'Nauru', isCareCountry: false },
  { code: 'NU', nameEs: 'Niue', namePt: 'Niue', isCareCountry: false },
  { code: 'NZ', nameEs: 'Nueva Zelanda', namePt: 'Nova Zelândia', isCareCountry: false },
  { code: 'OM', nameEs: 'Omán', namePt: 'Omã', isCareCountry: false },
  { code: 'PA', nameEs: 'Panamá', namePt: 'Panamá', isCareCountry: false },
  { code: 'PE', nameEs: 'Perú', namePt: 'Peru', isCareCountry: false },
  { code: 'PF', nameEs: 'Polinesia Francesa', namePt: 'Polinésia Francesa', isCareCountry: false },
  { code: 'PG', nameEs: 'Papúa Nueva Guinea', namePt: 'Papua-Nova Guiné', isCareCountry: false },
  { code: 'PH', nameEs: 'Filipinas', namePt: 'Filipinas', isCareCountry: false },
  { code: 'PK', nameEs: 'Pakistán', namePt: 'Paquistão', isCareCountry: false },
  { code: 'PL', nameEs: 'Polonia', namePt: 'Polônia', isCareCountry: false },
  { code: 'PM', nameEs: 'San Pedro y Miquelón', namePt: 'São Pedro e Miquelão', isCareCountry: false },
  { code: 'PN', nameEs: 'Islas Pitcairn', namePt: 'Ilhas Pitcairn', isCareCountry: false },
  { code: 'PR', nameEs: 'Puerto Rico', namePt: 'Porto Rico', isCareCountry: false },
  { code: 'PS', nameEs: 'Territorios Palestinos', namePt: 'Territórios palestinos', isCareCountry: false },
  { code: 'PT', nameEs: 'Portugal', namePt: 'Portugal', isCareCountry: false },
  { code: 'PW', nameEs: 'Palaos', namePt: 'Palau', isCareCountry: false },
  { code: 'PY', nameEs: 'Paraguay', namePt: 'Paraguai', isCareCountry: false },
  { code: 'QA', nameEs: 'Catar', namePt: 'Catar', isCareCountry: false },
  { code: 'RE', nameEs: 'Reunión', namePt: 'Reunião', isCareCountry: false },
  { code: 'RO', nameEs: 'Rumanía', namePt: 'Romênia', isCareCountry: false },
  { code: 'RS', nameEs: 'Serbia', namePt: 'Sérvia', isCareCountry: false },
  { code: 'RU', nameEs: 'Rusia', namePt: 'Rússia', isCareCountry: false },
  { code: 'RW', nameEs: 'Ruanda', namePt: 'Ruanda', isCareCountry: false },
  { code: 'SA', nameEs: 'Arabia Saudí', namePt: 'Arábia Saudita', isCareCountry: false },
  { code: 'SB', nameEs: 'Islas Salomón', namePt: 'Ilhas Salomão', isCareCountry: false },
  { code: 'SC', nameEs: 'Seychelles', namePt: 'Seicheles', isCareCountry: false },
  { code: 'SD', nameEs: 'Sudán', namePt: 'Sudão', isCareCountry: false },
  { code: 'SE', nameEs: 'Suecia', namePt: 'Suécia', isCareCountry: false },
  { code: 'SG', nameEs: 'Singapur', namePt: 'Singapura', isCareCountry: false },
  { code: 'SH', nameEs: 'Santa Elena', namePt: 'Santa Helena', isCareCountry: false },
  { code: 'SI', nameEs: 'Eslovenia', namePt: 'Eslovênia', isCareCountry: false },
  { code: 'SJ', nameEs: 'Svalbard y Jan Mayen', namePt: 'Svalbard e Jan Mayen', isCareCountry: false },
  { code: 'SK', nameEs: 'Eslovaquia', namePt: 'Eslováquia', isCareCountry: false },
  { code: 'SL', nameEs: 'Sierra Leona', namePt: 'Serra Leoa', isCareCountry: false },
  { code: 'SM', nameEs: 'San Marino', namePt: 'San Marino', isCareCountry: false },
  { code: 'SN', nameEs: 'Senegal', namePt: 'Senegal', isCareCountry: false },
  { code: 'SO', nameEs: 'Somalia', namePt: 'Somália', isCareCountry: false },
  { code: 'SR', nameEs: 'Surinam', namePt: 'Suriname', isCareCountry: false },
  { code: 'SS', nameEs: 'Sudán del Sur', namePt: 'Sudão do Sul', isCareCountry: false },
  { code: 'ST', nameEs: 'Santo Tomé y Príncipe', namePt: 'São Tomé e Príncipe', isCareCountry: false },
  { code: 'SV', nameEs: 'El Salvador', namePt: 'El Salvador', isCareCountry: false },
  { code: 'SX', nameEs: 'Sint Maarten', namePt: 'Sint Maarten', isCareCountry: false },
  { code: 'SY', nameEs: 'Siria', namePt: 'Síria', isCareCountry: false },
  { code: 'SZ', nameEs: 'Esuatini', namePt: 'Essuatíni', isCareCountry: false },
  { code: 'TC', nameEs: 'Islas Turcas y Caicos', namePt: 'Ilhas Turcas e Caicos', isCareCountry: false },
  { code: 'TD', nameEs: 'Chad', namePt: 'Chade', isCareCountry: false },
  { code: 'TF', nameEs: 'Territorios Australes Franceses', namePt: 'Territórios Franceses do Sul', isCareCountry: false },
  { code: 'TG', nameEs: 'Togo', namePt: 'Togo', isCareCountry: false },
  { code: 'TH', nameEs: 'Tailandia', namePt: 'Tailândia', isCareCountry: false },
  { code: 'TJ', nameEs: 'Tayikistán', namePt: 'Tadjiquistão', isCareCountry: false },
  { code: 'TK', nameEs: 'Tokelau', namePt: 'Tokelau', isCareCountry: false },
  { code: 'TL', nameEs: 'Timor-Leste', namePt: 'Timor-Leste', isCareCountry: false },
  { code: 'TM', nameEs: 'Turkmenistán', namePt: 'Turcomenistão', isCareCountry: false },
  { code: 'TN', nameEs: 'Túnez', namePt: 'Tunísia', isCareCountry: false },
  { code: 'TO', nameEs: 'Tonga', namePt: 'Tonga', isCareCountry: false },
  { code: 'TR', nameEs: 'Turquía', namePt: 'Turquia', isCareCountry: false },
  { code: 'TT', nameEs: 'Trinidad y Tobago', namePt: 'Trinidad e Tobago', isCareCountry: false },
  { code: 'TV', nameEs: 'Tuvalu', namePt: 'Tuvalu', isCareCountry: false },
  { code: 'TW', nameEs: 'Taiwán', namePt: 'Taiwan', isCareCountry: false },
  { code: 'TZ', nameEs: 'Tanzania', namePt: 'Tanzânia', isCareCountry: false },
  { code: 'UA', nameEs: 'Ucrania', namePt: 'Ucrânia', isCareCountry: false },
  { code: 'UG', nameEs: 'Uganda', namePt: 'Uganda', isCareCountry: false },
  { code: 'UM', nameEs: 'Islas menores alejadas de EE. UU.', namePt: 'Ilhas Menores Distantes dos EUA', isCareCountry: false },
  { code: 'US', nameEs: 'Estados Unidos', namePt: 'Estados Unidos', isCareCountry: false },
  { code: 'UY', nameEs: 'Uruguay', namePt: 'Uruguai', isCareCountry: false },
  { code: 'UZ', nameEs: 'Uzbekistán', namePt: 'Uzbequistão', isCareCountry: false },
  { code: 'VA', nameEs: 'Ciudad del Vaticano', namePt: 'Cidade do Vaticano', isCareCountry: false },
  { code: 'VC', nameEs: 'San Vicente y las Granadinas', namePt: 'São Vicente e Granadinas', isCareCountry: false },
  { code: 'VE', nameEs: 'Venezuela', namePt: 'Venezuela', isCareCountry: false },
  { code: 'VG', nameEs: 'Islas Vírgenes Británicas', namePt: 'Ilhas Virgens Britânicas', isCareCountry: false },
  { code: 'VI', nameEs: 'Islas Vírgenes de EE. UU.', namePt: 'Ilhas Virgens Americanas', isCareCountry: false },
  { code: 'VN', nameEs: 'Vietnam', namePt: 'Vietnã', isCareCountry: false },
  { code: 'VU', nameEs: 'Vanuatu', namePt: 'Vanuatu', isCareCountry: false },
  { code: 'WF', nameEs: 'Wallis y Futuna', namePt: 'Wallis e Futuna', isCareCountry: false },
  { code: 'WS', nameEs: 'Samoa', namePt: 'Samoa', isCareCountry: false },
  { code: 'YE', nameEs: 'Yemen', namePt: 'Iêmen', isCareCountry: false },
  { code: 'YT', nameEs: 'Mayotte', namePt: 'Mayotte', isCareCountry: false },
  { code: 'ZA', nameEs: 'Sudáfrica', namePt: 'África do Sul', isCareCountry: false },
  { code: 'ZM', nameEs: 'Zambia', namePt: 'Zâmbia', isCareCountry: false },
  { code: 'ZW', nameEs: 'Zimbabue', namePt: 'Zimbábue', isCareCountry: false },
] as const;

export type IsoCountryCode = (typeof ISO_COUNTRIES)[number]['code'];

const COUNTRY_BY_CODE = new Map<string, IsoCountrySpec>(
  ISO_COUNTRIES.map((entry) => [entry.code, entry]),
);

export const ISO_COUNTRY_CODE_SET: ReadonlySet<string> = new Set(
  ISO_COUNTRIES.map((entry) => entry.code),
);

const STRICT_ISO_ALPHA2_RE = /^[A-Z]{2}$/;

export interface CountryValidationResult {
  ok: boolean;
  value?: string | null;
  error?: string;
}

/**
 * Strictly validates an ISO 3166-1 alpha-2 country code.
 * Rejects lowercase codes (e.g. "ar"), free-text names (e.g. "Argentina"),
 * and unsupported country codes without silent guessing.
 */
export function validateStrictIsoCountryCode(
  value: unknown,
  locale: 'es' | 'pt' = 'es',
): CountryValidationResult {
  if (value === null || value === undefined) {
    return { ok: true, value: null };
  }

  if (typeof value !== 'string') {
    return {
      ok: false,
      error:
        locale === 'pt'
          ? 'O código do país deve ser uma string ISO 3166-1 alpha-2 válida.'
          : 'El código de país debe ser un string ISO 3166-1 alpha-2 válido.',
    };
  }

  const trimmed = value.trim();
  if (trimmed === '') {
    return { ok: true, value: null };
  }

  if (!STRICT_ISO_ALPHA2_RE.test(trimmed)) {
    return {
      ok: false,
      error:
        locale === 'pt'
          ? 'Informe um código de país ISO 3166-1 alpha-2 em maiúsculas (ex.: AR, BR, UY). Texto livre ou minúsculas são rejeitados.'
          : 'Ingresá un código de país ISO 3166-1 alpha-2 en mayúsculas (ej.: AR, BR, UY). No se acepta texto libre ni minúsculas.',
    };
  }

  if (!ISO_COUNTRY_CODE_SET.has(trimmed)) {
    return {
      ok: false,
      error:
        locale === 'pt'
          ? `Código de país não suportado (${trimmed}). Selecione um país da lista oficial.`
          : `Código de país no soportado (${trimmed}). Seleccioná un país de la lista oficial.`,
    };
  }

  return { ok: true, value: trimmed };
}

export function getCountryLabel(
  code: string | null | undefined,
  locale: 'es' | 'pt' = 'es',
): string {
  if (!code) return '';
  const entry = COUNTRY_BY_CODE.get(code);
  if (!entry) return code;
  return locale === 'pt' ? entry.namePt : entry.nameEs;
}

export function getCountrySelectOptions(locale: 'es' | 'pt' = 'es'): Array<{
  value: string;
  label: string;
}> {
  const placeholder = locale === 'pt' ? 'Selecionar país (ISO)' : 'Seleccionar país (ISO)';
  const sorted = [...ISO_COUNTRIES].sort((a, b) => {
    const labelA = locale === 'pt' ? a.namePt : a.nameEs;
    const labelB = locale === 'pt' ? b.namePt : b.nameEs;
    return labelA.localeCompare(labelB, locale);
  });

  return [
    { value: '', label: placeholder },
    ...sorted.map((entry) => ({
      value: entry.code,
      label: `${locale === 'pt' ? entry.namePt : entry.nameEs} (${entry.code})`,
    })),
  ];
}

export function createStrictIsoCountryZodSchema(locale: 'es' | 'pt' = 'es') {
  return z
    .string()
    .transform((raw, ctx) => {
      const checked = validateStrictIsoCountryCode(raw, locale);
      if (!checked.ok) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: checked.error ?? 'Código de país ISO inválido',
        });
        return z.NEVER;
      }
      return checked.value ?? null;
    })
    .nullable()
    .optional();
}
