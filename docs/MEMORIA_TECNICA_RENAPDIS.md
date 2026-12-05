# Memoria Técnica: Plataforma AutaMedica v0.1.0

## 1. Descripción General

AutaMedica es una plataforma integral de telemedicina y gestión de prescripciones electrónicas diseñada bajo los estándares de interoperabilidad del Ministerio de Salud de la Nación (RDIar). La solución permite la interacción segura entre médicos, pacientes y farmacias, garantizando la trazabilidad y legalidad de cada acto médico.

## 2. Arquitectura de Software e Interoperabilidad

- **Modelo de Información:** Basado íntegramente en el estándar internacional **HL7 FHIR R4**. Esto asegura que las recetas emitidas puedan ser interpretadas por otros nodos de la Red Nacional de Salud Digital.
- **Identificación de Profesionales:** Integración nativa con servicios **REFEPS** (Red Federal de Registros de Profesionales de la Salud) para la validación automática de matrículas y estados de habilitación.
- **Seguridad y Privacidad:** Cumplimiento con la **Ley 25.326** (Protección de Datos Personales). Los datos sensibles se encuentran encriptados (AES-256) y el acceso está regulado por políticas de Row Level Security (RLS).

## 3. Prescripción, firma y atribución del profesional

La firma corresponde al profesional que prescribe. AutaMedica genera y gestiona el documento, conserva la evidencia, aplica controles de integridad y facilita su consulta; no sustituye al médico como firmante ni utiliza una firma corporativa común para distintos profesionales.

La normativa argentina distingue dos modalidades:

- **Receta electrónica:** firmada por el profesional con firma electrónica, conforme al Decreto 98/2023 y sus modificatorios.
- **Receta digital:** firmada por el profesional con firma digital y sello de competencia digital.

La firma digital no es requisito universal para toda receta electrónica. No afirmar que la Ley 27.553 exige que todas las recetas se firmen con certificados X.509 ni que la integración con una Autoridad Certificante o PFDR sea condición legal general para operar.

- **CUIR:** identificador único de la receta definido por la autoridad sanitaria. Identifica la prescripción; no es una firma.
- **QR:** facilita la consulta del registro y del estado disponible en el sistema. El QR no sustituye la firma del profesional ni acredita por sí solo una firma digital certificada.
- **Firma digital:** cuando se utiliza esta modalidad, el certificado y la firma deben cumplir la Ley 25.506 y la receta digital debe incorporar el sello de competencia digital correspondiente.

AutaMedica tiene como antecedente de registro ReNaPDiS el identificador 0268. La inscripción registral no debe presentarse por sí sola como homologación de cada integración o emisión concreta.

## 4. Repositorio e interoperabilidad de recetas

La Resolución 2214/2025 exige que la información de las recetas emitidas quede resguardada en un repositorio registrado en ReNaPDiS y establece el uso de CUIR y los lineamientos de interoperabilidad. La función registral de AutaMedica (plataforma emisora, repositorio o ambas) debe describirse según la constancia vigente y la arquitectura efectivamente habilitada; no presumir que todo registro de plataforma equivale automáticamente a registro como repositorio.

Las farmacias acceden a la receta mediante los repositorios y canales de interoperabilidad previstos por la normativa y los convenios aplicables. No afirmar que cualquier farmacia puede acceder directamente a un repositorio propio de AutaMedica sin autenticación, autorización ni interoperabilidad verificada.

**Referencia normativa y operativa:** consultar `docs/legal/firma-medica-argentina.md`.
