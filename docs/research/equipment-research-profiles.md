# Initial equipment research profiles

**Project:** WerkMonitor
**Prepared:** 2026-12-03
**Status:** Preliminary desk research. Manufacturer examples below are documentation examples, not claims about the most common brands in German hospitals.

## Purpose and boundaries

This note starts the research record for the three equipment categories in the project specification:

1. Blood Bank Refrigerator
2. Ultra-Low Temperature Freezer
3. Medical Incubator

The aim is to learn what each device measures, what alarms and interfaces may be available, and what information is needed to improve the synthetic simulators or connect real equipment. This note is not a clinical protocol, a validated alarm configuration, or a statement that every model exposes the same data.

The current local demo includes a Modbus blood-refrigerator simulator and REST simulators for a ULT freezer and neonatal incubator. The simulator signal lists and demo alarm values are implementation examples only. The neonatal simulator sends equipment-environment values and contains no patient identifiers or patient measurements.

| Demo category | Synthetic values currently sent |
|---|---|
| Blood refrigerator | Internal, setpoint and ambient temperature; door, compressor and power-source state; backup battery level |
| ULT freezer | Chamber, setpoint and ambient temperature; door, compressor and power-source state; backup battery level |
| Neonatal incubator | Air, setpoint and ambient temperature; relative humidity; heater output; access-door and power-source state; backup battery level |

These simulator payloads are intentionally smaller than the candidate signals discussed below. Extend them only after checking the documentation for a specific model and keeping equipment configuration separate from hospital-approved alert policy.

## Research method

Use sources in this order:

1. German professional guidance and current standards for the equipment category.
2. The manufacturer’s manual for a specific model and software or hardware revision.
3. The manufacturer’s communication, interface, alarm, and service documents. A marketing page alone is not enough to confirm protocol support.
4. Confirmation from the hospital’s biomedical engineering team and the responsible laboratory, transfusion service, or neonatal unit before selecting operating limits or connecting equipment.

For every fact used in the project, record the machine category, exact manufacturer and model, document title and revision, page or section, URL, access date, and whether it is a sourced fact, an assumption, or a question to verify. Keep product operating limits separate from the monitoring application’s alert thresholds.

### Research log template

| Date | Machine and exact model | Claim or question | Source, revision and page | Evidence or answer | Follow-up owner |
|---|---|---|---|---|---|
| YYYY-MM-DD | To be selected | Does this model expose a read-only live interface? | Manufacturer interface manual, section/page | Pending | Biomedical engineering / manufacturer |

## 1. Blood Bank Refrigerator

### Reference product image

[![B Medical Systems B501 blood bank refrigerator](https://www.bmedicalsystems.com/en/wp-content/uploads/sites/2/2020/11/B501-side-close.png)](https://www.bmedicalsystems.com/en/product/b501/)

*Illustrative model: B Medical Systems B501. Image and model details: [manufacturer product page](https://www.bmedicalsystems.com/en/product/b501/).*

### What it does

A blood bank refrigerator stores specified blood components under controlled conditions. The required storage process depends on the product being stored and the hospital’s validated procedure. The German Medical Association’s Hämotherapie guideline discusses monitoring and documentation of blood-product storage and quality procedures. Its stated storage values and scope must be read in context; do not apply one value to every blood product or every hospital process. [S1]

DIN 13277:2022-05 is the current German standard listed for laboratory and medical refrigerators/freezers. It replaces DIN 58371 and includes blood-conservation refrigerators among other storage equipment. The standard catalogue describes the blood-conservation refrigerator category at a 4 °C target setpoint. The full standard contains the actual technical requirements and is not fully available on its catalogue page. [S2]

### Measurements and states to investigate

| Candidate data | Typical unit or form | Research note |
|---|---|---|
| Internal/chamber temperature | °C | Confirm which sensor is reported, its location, calibration, resolution, and whether the displayed and regulation sensor values differ. |
| Temperature setpoint and limits | °C | Device configuration is not automatically the hospital’s approved alert policy. Record the source and responsible approver. |
| Door state or door-open duration | Open/closed or seconds | Confirm whether the device exposes a door switch and whether it reports duration or only an alarm. |
| Temperature alarm and device status | Alarm code/state | Find the model’s alarm list, severity, reset behavior, and whether a remote alarm is available. |
| Power or refrigeration status | State/code | Check the exact model’s power-failure and system-fault signals. |
| Minimum/maximum temperature and event history | °C and timestamped events | These can be available on the device or vendor monitoring software; do not assume they are available as a live point. |

As one manufacturer example, B Medical Systems’ B501 page lists a +4 °C setpoint, model-specific +2.5 °C and +5.5 °C alarm limits, USB/SD data export, and vendor remote-monitoring features. These are B501 product details, not universal blood-fridge thresholds. Its wider product documentation describes temperature, setpoint, door state, compressor runtime, alarms, and a vendor DCU using Ethernet/RS-485 and digital I/O; the described vendor monitoring software also offers a read-only REST API. Verify the exact B501 configuration and interface licence before treating those as available to WerkMonitor. [S3][S4]

### Simulator requirements to consider

The simulator should be able to produce stable operation, gradual temperature drift, a warm or cold excursion, door opening, power loss, sensor fault, and communications loss. Alert limits should be configuration inputs supported by the selected model and the hospital’s process; they should not be hard-coded as generally safe values.

## 2. Ultra-Low Temperature Freezer

### Reference product image

[![Thermo Scientific TSX Core Series ultra-low temperature freezer](https://www.thermofisher.com/content/dam/tfsite/images/storefront/ULT/tsx-core-features.jpg)](https://www.thermofisher.com/us/en/home/life-science/lab-equipment/cold-storage/ult-freezers/models/tsx-core-series.html)

*Illustrative product-family image: Thermo Scientific TSX Core Series. Image and model details: [manufacturer product page](https://www.thermofisher.com/us/en/home/life-science/lab-equipment/cold-storage/ult-freezers/models/tsx-core-series.html).*

### What it does

An ultra-low temperature freezer is used for specific frozen products in laboratory, pharmaceutical, and related storage workflows. DIN 13277 includes ULT storage equipment for products in a target range from −90 °C to −20 °C. The correct storage setting depends on what is stored and its governing procedure; an ULT freezer is not one universal “hospital freezer.” [S2]

As an example of model-specific variation, Thermo Fisher’s TSX Core manual describes a product family intended for long-term storage between −50 °C and −86 °C. That range is specific to the referenced product family and must not be copied as a universal limit. [S5]

### Measurements and states to investigate

| Candidate data | Typical unit or form | Research note |
|---|---|---|
| Cabinet/chamber temperature | °C | Establish the monitored probe, allowed variation, accuracy, and logging interval from the exact manual. |
| Setpoint and high/low temperature state | °C and alarm state | Obtain the facility’s validated storage limits separately from the freezer’s own control settings. |
| Door state/open duration | Open/closed or seconds | Confirm whether the device exposes a door signal and/or only a local alarm. |
| Power, refrigeration, and probe status | State/code | Device-specific faults may include power failure, compressor/refrigeration faults, or probe failure. |
| Backup-system and communication status | State/code | Battery, backup refrigeration, and lost-communication indicators are model- and option-dependent. |
| Ambient temperature or compressor/evaporator data | °C or device values | Some connected systems report these; they may not be available from every freezer. |

Thermo Fisher’s TSX DeviceLink material lists cabinet and ambient temperature, setpoint, warm/cold alarms, door-open, power, refrigeration-system, probe, backup-battery, and communication conditions for supported TSX configurations. The material describes Wi-Fi/cloud monitoring and notes that availability varies by region. Other models may provide serial connections, analog outputs, or dry alarm contacts; these are not equivalent to Modbus TCP or OPC UA. Confirm the exact model, option, and interface specification with the manufacturer. [S6][S7]

### Simulator requirements to consider

Useful scenarios include steady storage, slow warming after a door is left open, a temperature excursion, mains failure, probe failure, refrigeration fault, and loss of gateway communication. Keep the storage profile and alarm settings configurable so a future model does not require changing the database schema or rewriting generic dashboard rendering.

## 3. Medical Incubator — neonatal interpretation

### Reference product image

[![Dräger Isolette C2000 neonatal incubator](https://www.draeger.com/Media/Content/Products/Slideshow/draeger-isolette-c2000-with-cabinet-stand-neonatal-closed-care-3-2-MT-0581-2008_D.jpg)](https://www.draeger.com/en_in/Products/Isolette-C2000-with-Cabinet-Stand)

*Illustrative model: Dräger Isolette C2000. Image and model details: [manufacturer product page](https://www.draeger.com/en_in/Products/Isolette-C2000-with-Cabinet-Stand).*

### Important category decision

This profile interprets “Medical Incubator” as a neonatal/infant incubator used in a neonatal care setting. A CO₂ laboratory cell-culture incubator is a different machine category; use the alternative profile below if that is what the project intends to simulate instead.

DIN EN IEC 60601-2-19:2024-10 is the current German standard listing for the basic safety and essential performance of infant incubators. Its scope is specific to infant incubators and excludes categories such as infant transport incubators and infant heaters. Read the scope and the actual standard before making product or safety claims. [S8]

### Measurements and states to investigate

| Candidate data | Typical unit or form | Research note |
|---|---|---|
| Incubator air temperature | °C | Device measurement and control temperature have specific definitions and sensor positions; use the exact manual. |
| Skin-probe temperature | °C | Patient-related data, only present when the option/probe is fitted. Treat as sensitive and high-risk. |
| Relative humidity | % RH | May be optional and model-specific. |
| Oxygen concentration | % O₂ | May be an optional control system. Verify that it is installed before expecting the metric. |
| Heater output and alarm status | % or state/code | Useful for equipment state, but do not interpret it as a clinical decision. |
| Probe, access-panel, and power-failure state | State/code | Confirm exact alarm names and reporting behavior in the IFU. |

The Dräger Isolette C2000 instructions list air, Skin 1, Skin 2, oxygen, humidity, heater power, and weight trend items. They also describe a communication link to an external central or bedside monitor and include safety requirements for equipment connected to that port. The manual’s port description does not itself establish that the interface is Modbus or that it is approved for a third-party gateway. Obtain the device-specific communication specification from the manufacturer. [S9]

### Simulator and safety boundary

For a development simulator, use synthetic device readings and equipment faults only. Do not use patient identifiers or real patient measurements. Do not attempt to control an incubator, suppress its alarms, or replace its built-in alarm system. Alarm thresholds and response workflows require the device instructions and approval by the neonatal clinical engineering and care teams.

## Alternative profile if the intended machine is a laboratory CO₂ incubator

### Reference product image

[![Eppendorf CellXpert C170i CO2 laboratory incubator](https://www.eppendorf.com/product-media/img/global/922484/New-Brunswick_CO2-Incubators_CellXpert-C170i_flat-hero-front-view-left-handle_product.jpg?height=810&impolicy=fixed&width=1080)](https://www.eppendorf.com/us-en/Products/Cell-Incubation/CO2-Incubators/CellXpert-C170i-p-PF-846827)

*Illustrative model: Eppendorf CellXpert C170i. This is a laboratory CO₂ incubator, not a neonatal incubator. Image and model details: [manufacturer product page](https://www.eppendorf.com/us-en/Products/Cell-Incubation/CO2-Incubators/CellXpert-C170i-p-PF-846827).*

A CO₂ incubator is used to control a laboratory chamber environment, commonly temperature and CO₂; optional sensors can include O₂, humidity, or water level. These are laboratory process variables, not neonatal patient measurements.

The Eppendorf CellXpert C170i manual describes temperature and CO₂, optional O₂ and humidity sensors, an optional water-level sensor, and door-open messages. Its BMS relay can report configured temperature, CO₂, O₂, water-level, error/warning, and power-failure alarms. The manual also describes vendor-suite connectivity requiring accessories. These details are specific to that model and configuration. [S10]

If this is the intended machine, revise the project specification from “Medical Incubator” to “CO₂ Laboratory Incubator,” then document the exact model and its available signals. Do not use neonatal incubator requirements for a laboratory incubator.

## German development and operational checks

- Keep the hospital’s original equipment alarms as the primary safety mechanism. WerkMonitor is currently a prototype and must not be represented as a certified safety system.
- Use the manufacturer’s supported read-only telemetry interface where possible. A dry-contact alarm output can communicate an alarm state but may not expose live temperatures or detailed fault codes.
- The German Medical Devices Operator Ordinance (MPBetreibV) covers operating and using medical devices, including relevant installation, maintenance, checks, and IT-security duties. Confirm applicability with the hospital operator and responsible experts. [S11]
- BfArM explains that the regulatory status of software depends on its concrete intended purpose. Monitoring, interpretation, or alarm functions can affect that assessment; this note does not determine WerkMonitor’s classification. Obtain regulatory advice before real clinical deployment. [S12]
- Document data ownership, authentication, encryption, network placement, audit history, time synchronization, offline behavior, and how an operator acknowledges an incident before connecting to a hospital network.

## Questions to resolve before building the next simulators

1. Does the third machine mean a neonatal incubator or a CO₂ laboratory incubator?
2. Which exact manufacturer/model will be used as the documentation example for each simulator? These examples should be labelled as examples until a hospital’s installed models are known.
3. For each selected model, what signals can be read without changing device settings, and through which supported interface?
4. Which storage or operating limits come from a hospital SOP, product instructions, or responsible clinical/lab team?
5. Who owns incident response when WerkMonitor receives a device alarm, and what does the project do when its own network connection fails?

## Sources

All sources below were reviewed on 2026-12-03. Manufacturer materials are examples for named product lines; they are not evidence that those models are installed in a particular German hospital.

- **[S1]** German Medical Association, Richtlinie Hämotherapie (full guideline and 2023 change document): [full guideline PDF](https://www.bundesaerztekammer.de/fileadmin/user_upload/_old-files/downloads/pdf-Ordner/RL/RiliH_Lese.pdf) and [2023 change PDF](https://www.bundesaerztekammer.de/fileadmin/user_upload/BAEK/Themen/Medizin_und_Ethik/Rili-Haemotherapie_AEnderungsversion_2017-2023_neu.pdf).
- **[S2]** DIN Media, DIN 13277:2022-05, Refrigerators and freezers for laboratory and medical applications: [current standard record and scope](https://www.dinmedia.de/en/standard/din-13277/351406882?indexName=prod_dinmedia_products).
- **[S3]** B Medical Systems, B501 Blood Bank Refrigerator: [product specifications and manuals](https://www.bmedicalsystems.com/en/product/b501/).
- **[S4]** B Medical Systems, B Range and DCU/monitoring brochure: [manufacturer PDF](https://www.bmedicalsystems.com/en/wp-content/uploads/sites/2/2024/11/BR_LUX_BMS_B__EN_ED102024.pdf).
- **[S5]** Thermo Fisher Scientific, TSX Core ULT Freezer User Manual, document 334555H01: [manual page](https://knowledge1.thermofisher.com/Lab_Equipment/Cold_Storage_Systems/Cold_Storage_Equipment_Operator_Manuals/ULT_Freezer_Operator_Manuals/Thermo_Scientific_Operator_Manuals/334555H01_-_TSX_Core_ULT_Freezers_-_User_Manual).
- **[S6]** Thermo Fisher Scientific, DeviceLink monitoring for TSX ULT freezers: [manufacturer PDF](https://documents.thermofisher.com/TFS-Assets/LPD/brochures/TSX%20ULT%20DeviceLink_EN_04022021.pdf).
- **[S7]** Thermo Fisher Scientific, TSX ULT freezer product flyer describing model-family remote outputs: [manufacturer PDF](https://assets.thermofisher.com/TFS-Assets/LPD/Flyers/TSXSeriesULT-Flyer.pdf).
- **[S8]** DIN Media, DIN EN IEC 60601-2-19:2024-10, infant-incubator safety and essential performance: [current standard record](https://www.dinmedia.de/en/standard/din-en-iec-60601-2-19/381456023).
- **[S9]** Dräger, Isolette C2000 Instructions for Use: [manufacturer PDF](https://www.draeger.com/Content/Documents/Products/isolette-c2000-ifu-mu26792-en.pdf).
- **[S10]** Eppendorf, CellXpert C170i CO₂ Incubator Operating Manual: [manufacturer PDF](https://www.eppendorf.com/product-media/doc/en/510060/CO2-Incubators_Operating-manual_CellXpert-C170i.pdf).
- **[S11]** German Federal Ministry of Justice, MPBetreibV: [current law text](https://www.gesetze-im-internet.de/mpbetreibv_2025/BJNR0260B0025.html).
- **[S12]** BfArM, regulatory status and classification of medical devices/software: [official guidance](https://www.bfarm.de/EN/Medical-devices/Tasks/Differentiation-and-classification/_artikel.html).
- **[S13]** Thermo Fisher Scientific, TSX Core Series ULT Freezers: [manufacturer product page and reference image](https://www.thermofisher.com/us/en/home/life-science/lab-equipment/cold-storage/ult-freezers/models/tsx-core-series.html).
- **[S14]** Dräger, Isolette C2000 with Cabinet Stand: [manufacturer product page and reference image](https://www.draeger.com/en_in/Products/Isolette-C2000-with-Cabinet-Stand).
- **[S15]** Eppendorf, CellXpert C170i cell culture incubator: [manufacturer product page and reference image](https://www.eppendorf.com/us-en/Products/Cell-Incubation/CO2-Incubators/CellXpert-C170i-p-PF-846827).
