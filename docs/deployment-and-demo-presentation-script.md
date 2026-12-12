# HarvestGo: Deployment Requirements and System Demonstration

## 20-minute presentation script

**Suggested split:** 7 minutes for the system and deployment briefing, followed by 13 minutes for the live demonstration. The bracketed text is a presenter cue; the quoted text is the spoken script.

### Before presenting

- Use a prepared demonstration environment and test accounts for both the General Manager and Staff roles. Do not display real passwords, API keys, or private farm information.
- Confirm that the demonstration database contains representative records for harvests, sales, expenses, activities, attendance, issues, documents, and crop requests.
- Confirm that the Supabase project has the required migrations applied in order. The repository README warns that migrations for newer crop-request, farm-supply, crop-stock, expense-quantity, and linked-sale features were not applied to the connected project at the time it was documented. Check the actual target project before promising those workflows.
- Resolve the document-replacement permission difference before presenting it as an SRS-conformance claim: the SRS says replacement is uploader-only, while the repository README and API allow the General Manager as well as the uploader.
- Test report generation, PDF download, and image uploads on the same deployment used for the presentation. Keep a previously generated sample PDF available as a fallback.
- Use a staging or demonstration account. Do not run database migrations during the presentation.

## Part 1 — System and deployment requirements (0:00–7:00)

### 0:00–1:00 — Opening and problem

**[Show the HarvestGo landing page or title slide.]**

> Good day. We are AgriSulong, and this is HarvestGo: a centralized farm operations monitoring and compliance documentation system for Kabutihan Farm in Amadeo, Cavite.
>
> The farm’s records—harvests, sales, expenses, training activities, and operational concerns—were maintained across separate manual records and spreadsheets. That made information retrieval and quarterly report preparation time-consuming. HarvestGo brings these records together and compiles the relevant information into a downloadable report.
>
> The system supports the farm’s internal recordkeeping and reporting. It does not automate farm machinery or submit reports directly to a government portal.

### 1:00–3:00 — System requirements and modules

**[Show the module navigation or a simple architecture slide.]**

> The Software Requirements Specification groups the system into five modules.
>
> First, **Harvest and Sales Records** covers harvest, sales of raw and value-added products, and operational expenses. The dashboard summarizes recorded activity and gross sales revenue. Gross revenue is sales before expenses; expenses are tracked separately and are not subtracted to produce net income.
>
> Second, **Training and Seminar Records** covers trainings, technical assistance, and information, education, and communication activities. Attendance is recorded as aggregate male and female counts for Farmers, Farm Youth, Tourists, and LGU Officials. We do not collect individual participant names or contact details for these counts.
>
> Third, the **ATI-Form Template Generator** compiles quarterly records into a PDF following the ATI-QF/PAD-119 Rev. 00 format. General Managers can also manage flexible report templates and their versions. The official ATI report remains on its dedicated renderer.
>
> Fourth, the **Operational Issues Tracker** records problems, actions taken, recommendations, categories, and links to relevant crops or activities.
>
> Fifth, **Security and Identity Management** authenticates users and limits access by role. The General Manager has administrative capabilities; Staff perform day-to-day data entry and can manage only their own records where the permission rules apply.
>
> The implemented workflow also includes crop requests, farm-supply inventory and movements, supporting documents, crop administration, and report history. We will include these supporting workflows in the demonstration.

### 3:00–5:00 — Architecture and deployment requirements

**[Show the architecture slide: browser → web app → API → Supabase; report generation path.]**

> HarvestGo is organized as an npm workspaces monorepo. The browser interface uses Next.js, React, Tailwind CSS, and TypeScript. The Node.js and Express API handles server-side operations. A shared package contains validation schemas and types used by the web and API applications.
>
> Supabase provides PostgreSQL storage, authentication, file storage, and Row-Level Security. The API generates report PDFs using Puppeteer. The web application and API need to be deployed with the correct production URLs and allowed origin configuration.
>
> For a production environment, the project plan estimates Vercel Pro for web and API hosting and Supabase Pro for database, authentication, and storage. These are planning assumptions, not proof that a production deployment or paid subscription is already active. The plan estimates **₱38,880 for the first year**, including a 20-percent usage reserve, based on its stated USD-to-PHP planning rate. Recheck current prices, usage limits, and ownership of the subscriptions before turnover.
>
> The repository requires Node.js 22 or newer; its setup guide recommends Node 24.11.1 or newer. The deployed services also need the configured Supabase project URL and keys, an accurate web origin, and a compatible runtime for Puppeteer’s browser-based PDF rendering.

### 5:00–6:00 — Security, privacy, and operations

> Production configuration must keep the Supabase service-role key and all other secrets on the server, never in browser code or screenshots. Access control is enforced through application roles and database policies; migrations and Row-Level Security must be reviewed and verified on the actual target project.
>
> The system is designed for authenticated use, validated data entry, role-restricted actions, and privacy-conscious attendance totals. Before go-live, the farm and project team should verify user permissions, private document storage, backup scheduling, and a tested restore procedure. The SRS leaves backup scheduling and restore testing to be confirmed, so those should be treated as deployment tasks, not assumed capabilities.
>
> The SRS targets include page loads within three seconds on a 25 Mbps connection under normal load, saves within two seconds, report generation within 60 seconds with up to 20 photos, and at least 10 concurrent users. These are acceptance targets and must be demonstrated by recorded tests in the intended environment.

### 6:00–7:00 — Project approach and handover

> The project plan uses an Agile, iterative approach: requirements and design are followed by development, user acceptance testing, fixes, and turnover. Its development plan maps recordkeeping, activities and documentation, reporting, and administration to four feature sprints.
>
> Deployment is not complete just because the application builds. The release checklist includes applying reviewed migrations in order to the intended Supabase project, configuring secrets and origins, verifying access policies, testing uploads and PDF generation, checking performance, and confirming backup and recovery procedures.
>
> After UAT and client sign-off, the handover includes the source repository, user and administrator guidance, report-generation instructions, and training for designated farm personnel. The project plan specifies three weeks of maintenance and support after final turnover.
>
> I will now demonstrate the main workflows using prepared data. I will begin with the dashboard, then show each of the five SRS modules and the related crop-request and inventory workflows.

## Part 2 — System demonstration (7:00–20:00)

### 7:00–8:00 — Sign-in, role, and dashboard

**[Sign in as the General Manager. Show the dashboard and navigation.]**

> I am signing in as the General Manager. The dashboard is the starting point for monitoring recorded farm activity and sales. The figures shown come from the selected account’s connected records; they are not sample totals generated to fill empty periods.
>
> Role permissions affect which actions are available. I will show administrative actions later, then briefly compare them with the Staff experience.

### 8:00–10:00 — Module 1: Harvest and Sales Records

**[Open Harvests; show a prepared record or add a demonstration harvest. Then open Expenses and Sales.]**

> This is the harvest record workflow. A record captures the crop, date, quantity, and unit, and is associated with its creator. Shared crop information can be reused in related records, while harvest date and sale date remain separate.
>
> Expenses are recorded separately with their crop, date, description, quantity when applicable, and amount. On the Sales page, users record the date, crop, product, sale type, and amount. The dashboard’s gross revenue is the sum of sales for the selected period; it does not subtract expenses.
>
> Forms validate entries before saving, and the system supports searching records. When applicable, the application also warns about possible duplicates. These controls are intended to improve consistency without changing the meaning of the underlying records.

**[If data is staged for it, show a raw sale linked to a harvest and point out the quantity safeguard.]**

> Where a raw sale is linked to a harvest, the database workflow helps prevent linked sales from exceeding the harvest quantity. This behavior depends on the corresponding migrations being applied to the active database.

### 10:00–11:00 — Supporting farm workflows: crop requests and supplies

**[Open Crop Requests, then Farm Supplies.]**

> Staff can submit a crop request and see its status; the General Manager reviews and approves or rejects requests. The farm-supplies page tracks inventory and stock movements, including restocking, usage, and adjustments where permitted.
>
> These are supporting workflows alongside the five principal SRS modules. They are database-dependent, so their availability must be confirmed against the migration status of the environment being demonstrated.

### 11:00–13:00 — Module 2: Training and Seminar Records

**[Open Activities. Show activity form or an existing activity and its attendance breakdown.]**

> This page records service activities such as training, technical assistance, and IEC distribution, including the title, date, description, and scope.
>
> Attendance is captured as whole-number male and female counts for each of the four participant types: Farmers, Farm Youth, Tourists, and LGU Officials. The system can show totals while avoiding personally identifying participant data.
>
> Activities can be searched and archived according to permissions. Archived activities remain available for future reference and reporting rather than being treated as disposable source data.

### 13:00–14:00 — Module 4: Operational Issues Tracker

**[Open Issues. Show a prepared issue and its category, action, recommendation, and links.]**

> The issues tracker records a farm concern, the action taken, and a recommendation for improvement. The record can be categorized and linked to a crop or farm activity, so it remains connected to the operational context.
>
> Users can search and filter the list. The General Manager can manage any concern, while Staff permissions are limited to concerns they created. Relevant issues can be included when compiling the quarterly report.

### 14:00–15:00 — Supporting documents

**[Open Documents. Show a prepared JPEG or PNG and its associated activity.]**

> Supporting photographs and documents provide evidence for activity records and reports. The system supports image uploads and displays the stored documentation.
>
> Image replacement retains its metadata. There is one requirement difference to clarify: the SRS specifies uploader-only replacement, while the current repository allows the General Manager as well as the uploader. We should confirm the client-approved rule before describing this as conformance. File-size limits, private-storage settings, and upload restrictions should also be verified for production.

### 15:00–18:00 — Module 3: ATI report generation and templates

**[Open Reports. Select a prepared year and quarter; show the data warning if present, continue or return as appropriate.]**

> This is the quarterly report workflow. I select a year and quarter, review any warning about missing data, and decide whether to complete the source records or continue with the available information.
>
> The report compiles the selected period’s harvest, sales, expenses, activities, attendance, concerns, and selected supporting images. The period matters: records outside the chosen quarter should not be included. Gross revenue remains the total of sales, with expenses shown separately.

**[Choose and order a prepared set of images if this is available in the demo; generate or open the prepared PDF.]**

> The result is a downloadable PDF using the official five-page landscape ATI-QF/PAD-119 Rev. 00 format. Generated reports are kept in report history with details such as the period, generating user, and template version. Farm personnel review the PDF and submit it manually; HarvestGo does not submit it to a government portal.

**[If time permits, open the template editor as the General Manager and show a draft or published version without making an unplanned change.]**

> The General Manager can manage flexible report templates, preview drafts, and publish versioned changes. Previously generated reports retain the version used to create them. The official ATI layout continues to use its dedicated renderer.

### 18:00–19:00 — Module 5: Security and Identity Management

**[Show user management as GM; then sign out and, if time permits, sign in with a prepared Staff account.]**

> This is the administrative user-management area. The General Manager manages accounts and roles; Staff do not have that administrative access. Users can change their own password, and the server applies role checks to protected actions.
>
> Staff can enter operational records and manage their own records where allowed, while the General Manager can manage records across users. These controls should be verified in the deployed application and database—not inferred from what buttons happen to be visible.
>
> The system also provides crop administration for the General Manager. Participant categories and crop lists support consistent entry across the relevant modules.

### 19:00–20:00 — Close

**[Return to the dashboard or show the generated report.]**

> To summarize, HarvestGo brings together harvests, sales and expenses; training and seminar activity; operational issues; supporting documents; and quarterly ATI report generation, with identity and access control across the system. Crop requests and farm-supply tracking extend the operational workflow.
>
> The system reduces the manual consolidation work, but it does not replace staff review or the farm’s responsibility to submit reports. A production handover is complete only after the target database is verified, migrations and permissions are checked, backup and recovery are tested, UAT is signed off, and the farm’s designated users are trained.
>
> Thank you. We are ready for your questions.

## Deployment and demonstration checklist

### Deployment prerequisites

- Production hosting for the Next.js web application and Node.js/Express API; the project plan budgets for Vercel Pro, subject to confirming the final hosting decision.
- A production Supabase project for PostgreSQL, authentication, and storage; the project plan budgets for Supabase Pro, subject to confirming the final subscription and storage requirements.
- A supported Node.js runtime. The root package manifest requires Node.js `>=22`; the repository setup guide recommends `24.11.1` or newer.
- Server-side environment configuration: `API_PORT`, production `WEB_ORIGIN`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and, only where needed for protected administrative operations, `SUPABASE_SERVICE_ROLE_KEY`. Never expose the service-role key to the browser or commit it to source control.
- Reviewed, ordered Supabase migrations applied to the correct environment, followed by checks for expected tables, functions, grants, and RLS policies. Take a backup and follow the team’s release procedure before production schema changes.
- Production verification for authentication, role permissions, uploads, private document access, API connectivity, Puppeteer/Chromium PDF rendering, report period boundaries, responsive browser behavior, and error handling.
- A documented backup schedule, restore test, monitoring/availability process, and named subscription owner before operational turnover. The SRS lists backup scheduling and restore testing as items to confirm.
- Recorded acceptance-test results for the SRS performance targets in the final hosting environment. Do not present targets as achieved results until measured.

### Sources used

- `HARVESTGO-SRS-V1-BSCS3-2-.md` (provided in Downloads)
- `[AgriSulong] PROJECT PLAN.md`, revision 3 (provided in Downloads)
- [Repository README](../README.md)
- [Environment variable example](../.env.example)
- [Farm-supply migration 0010](../supabase/migrations/0010_farm_supply_workflows.sql)
