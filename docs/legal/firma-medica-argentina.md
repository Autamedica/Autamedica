# Argentina — modelo de firma de recetas y documentos médicos de AutaMedica

**Actualizado: 05-12-2026.** Documento de referencia jurídico-operativa. Alcance: flujos argentinos. Brasil conserva su régimen y sus integraciones independientes.

## Conclusión ejecutiva

AutaMedica no necesita una firma digital corporativa ni una integración PFDR como condición legal universal para operar como plataforma de teleasistencia o para emitir recetas electrónicas. La firma del acto prescriptivo corresponde al profesional de salud que prescribe.

La normativa argentina distingue:

- **Receta electrónica:** documento sanitario firmado por el profesional con **firma electrónica**.
- **Receta digital:** documento sanitario firmado por el profesional con **firma digital y sello de competencia digital**.

Ambas modalidades se procesan mediante una plataforma habilitada/registrada y deben cumplir los restantes requisitos de identificación, contenido, vigencia, integridad, seguridad e interoperabilidad. No deben tratarse como sinónimos ni afirmarse que toda receta electrónica requiere firma digital.

La integración FirmAR/PFDR es una vía para el flujo de firma digital remota del profesional. No es, por sí misma, un requisito legal general para la existencia de AutaMedica ni para toda receta electrónica.

## 1. Obligaciones de la plataforma

1. La plataforma que emite prescripciones debe estar registrada en ReNaPDiS y ajustarse a los requerimientos técnicos y legales vigentes.
2. La información de la receta debe quedar resguardada en un repositorio registrado en ReNaPDiS. La categoría/función registral concreta de AutaMedica y el repositorio que respalda cada flujo deben verificarse contra la constancia registral y la arquitectura efectiva; no presumir que todo registro de plataforma equivale automáticamente a registro como repositorio.
3. Cada prescripción debe contar con el CUIR exigido por la normativa y el flujo de interoperabilidad aplicable.
4. La plataforma debe conservar evidencia de quién prescribió, qué documento confirmó, cuándo se emitió y qué versión/hash se firmó; además debe garantizar seguridad, confidencialidad, disponibilidad, integridad e inalterabilidad.

AutaMedica tiene registrada su plataforma en ReNaPDiS bajo el identificador **0268**, según la documentación institucional disponible. Esa inscripción no demuestra por sí sola que cada flujo concreto esté homologado, interoperando o habilitado en producción.

## 2. Firma de las recetas argentinas

El artículo 1 del Anexo del Decreto 98/2023, con las modificaciones vigentes, define expresamente la receta electrónica y la receta digital:

| Modalidad | Firma del documento | Requisito distintivo |
|---|---|---|
| Receta electrónica | Firma electrónica del profesional prescriptor | Atribución del firmante y evidencia suficiente de la firma |
| Receta digital | Firma digital del profesional prescriptor | Además, sello de competencia digital |

La Ley 27.553, en el artículo 19, inciso 7, de la Ley 17.132 según su texto actualizado, contempla que las prescripciones y recetas sean firmadas en forma manuscrita, electrónica o digital. Si se usa firma digital, se aplica la Ley 25.506 y debe intervenir un certificador en los términos de ese régimen.

**Regla para la documentación y el producto:** no escribir que “la Ley 27.553 exige firma digital para toda receta”. La exigencia de firma digital más sello de competencia corresponde a la modalidad denominada receta digital. La modalidad receta electrónica utiliza firma electrónica del profesional.

La firma debe ser atribuible al médico que realiza el acto. AutaMedica puede generar el documento, gestionar la autorización de firma, aplicar controles, almacenar la evidencia y distribuirlo; no debe sustituir al profesional como firmante ni compartir una identidad corporativa de firma para las recetas de distintos médicos.

## 3. Firma electrónica y firma digital no son equivalentes

La Ley 25.506:

- reconoce ambas figuras (art. 1);
- define la firma electrónica y dispone que, si es desconocida, quien la invoca debe acreditar su validez (art. 5);
- reconoce la presunción de autoría y la presunción de integridad para la firma digital válida (arts. 7 y 8);
- establece los requisitos de validez de la firma digital, incluido el certificado emitido o reconocido por un certificador licenciado (art. 9).

Por lo tanto:
- Un QR, un CUIR, una imagen escaneada de una firma o un login, considerados aisladamente, **no son automáticamente una firma electrónica válida**.
- Un mecanismo de firma electrónica debe vincular la acción con el profesional y conservar evidencia suficiente de su voluntad, autenticación, integridad y contexto.
- El QR/CUIR identifica y permite consultar una prescripción o un registro; **no sustituye la firma del profesional**.
- No atribuir a una firma electrónica las presunciones legales específicas de los artículos 7 y 8 de la Ley 25.506.

## 4. Certificados médicos y constancias

No trasladar automáticamente a todo certificado médico independiente el régimen técnico de la receta electrónica/digital.

El artículo 19, inciso 7, de la Ley 17.132, modificado por la Ley 27.553, menciona la facultad de prescribir o certificar **en recetas** manuscritas, electrónicas o digitales. Esa redacción no basta para afirmar que todo certificado laboral, escolar, de aptitud física o de reposo —como documento independiente— queda sujeto al mismo régimen específico de recetas o que la Ley 27.553 garantiza su aceptación universal.

Para cada clase de certificado deben verificarse:
- jurisdicción y reglas de ejercicio profesional aplicables;
- finalidad y destinatario (empleador, ART, escuela, universidad, gimnasio, organismo público, etc.);
- contenido mínimo y requisitos sectoriales;
- modalidad de firma y evidencia exigida por el destinatario o la norma específica.

La firma electrónica puede utilizarse como mecanismo de identificación y manifestación de voluntad cuando no existe una norma especial que exija otra forma, pero no tiene automáticamente las presunciones de autoría e integridad de una firma digital válida. No prometer que todo empleador, ART, universidad o institución está obligado a aceptar cualquier PDF o cualquier QR.

En certificados, denominar al código propio de consulta como **código de verificación de AutaMedica** o **identificador del documento**. Reservar la denominación **CUIR** para la Clave Única de Identificación de Receta asignada conforme al régimen oficial de prescripciones; no presentar un identificador interno de certificado como CUIR oficial.

## 5. FirmAR / PFDR

FirmAR/PFDR es una alternativa de firma digital remota. En el diseño de AutaMedica, cada profesional debe gestionar su propio certificado y autorizar individualmente cada firma (incluido el PIN/OTP que exija el servicio). La integración no habilita a AutaMedica a firmar por el profesional.

La autorización institucional, elegibilidad de la entidad integradora, credenciales, homologación, callback y verificación criptográfica son condiciones para **activar ese canal PFDR**, no requisitos universales para toda receta electrónica ni prueba de que la plataforma no pueda operar jurídicamente por otra modalidad de firma.

El expediente de integración PFDR de AutaMedica se tramita separadamente: `EX-2026-104186995-APN-DNFDEIT#JGM`. Su estado administrativo no determina por sí solo la validez de las modalidades de firma reconocidas por la normativa sanitaria.

## 6. Estado técnico del repositorio: no confundir con la obligación legal

A fecha de esta revisión se identifican los siguientes puntos:

- La integración FirmAR/PFDR permanece deshabilitada por su control de activación. Esto bloquea ese canal específico, no convierte a PFDR en una condición legal general para operar.
- **El código actual de emisión argentina sí mantiene un gate técnico de firma PAdES profesional:** `apps/web/src/lib/prescriptions/issue-prescription.service.ts` consulta un certificado activo y valida su elegibilidad antes de continuar; ante su ausencia devuelve `digital_signature_required`. También intenta cargar las credenciales de firma. Este comportamiento es una decisión/condición de la implementación actual, no una exigencia legal universal de firma digital para toda receta electrónica.
- El flujo de recuperación Farmalink también vuelve a exigir un certificado elegible antes de reconstruir el PDF. No describir ese gate técnico como mandato de la Ley 27.553.
- El emisor de certificados argentinos documenta un mecanismo diferenciado de confirmación de firma electrónica. La evidencia de preparación y pruebas disponible no autoriza a afirmar que toda emisión se encuentre validada en producción. Consultar `docs/clinical/ar-certificate-electronic-readiness-20261103.md`.
- La emisión oficial argentina sigue sujeta a los controles de ReNaPDiS, RCTA/CUIR, Farmalink cuando corresponda, validación profesional, repositorio e interoperabilidad. La eliminación o sustitución del gate PAdES requiere un cambio de software, pruebas, revisión legal y decisión de producto; no se logra modificando esta documentación.

**Consecuencia:** hoy existe una dependencia técnica real de certificado PAdES en el camino de emisión que implementa el código. No debe presentarse como una obligación normativa general. Si el objetivo de producto es operar con receta electrónica firmada electrónicamente, habrá que adaptar y validar el flujo de emisión para esa modalidad antes de declarar que la dependencia técnica quedó eliminada.

## 7. Brasil

No aplicar este análisis argentino a Brasil. Los flujos de receta y atestado de Brasil siguen sus propios requisitos, incluida la integración correspondiente con Memed/ICP-Brasil. No cambiar ni relajar las reglas BR como efecto de esta aclaración.

## 8. Referencias normativas oficiales

- [Ley 27.553 — texto actualizado](https://www.argentina.gob.ar/normativa/nacional/ley-27553-340919/actualizacion).
- [Decreto 98/2023 — texto actualizado, Anexo art. 1](https://www.argentina.gob.ar/normativa/nacional/decreto-98-2023-380005/actualizacion).
- [Decreto 345/2024 — modificación del Decreto 98/2023](https://www.argentina.gob.ar/normativa/nacional/decreto-345-2024-398297/texto).
- [Resolución 2214/2025 — prescripciones electrónicas o digitales](https://www.argentina.gob.ar/normativa/nacional/resoluci%C3%B3n-2214-2025-415349/texto).
- [Ley 25.506 — texto actualizado](https://www.argentina.gob.ar/normativa/nacional/ley-25506-70749/actualizacion).
- [Normativa ReNaPDiS — Ministerio de Salud](https://www.argentina.gob.ar/salud/digital/renapdis/normativa).

Este documento fija el criterio de documentación. No reemplaza una revisión legal de un flujo concreto ni prueba por sí mismo la habilitación de una emisión en producción.
