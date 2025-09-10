# Jira Status Builder Simplification Plan

## Files to Move to Analytics Project

### Analytics Core Files
- `dashboard-cli.js`
- `dashboard-generator.js` 
- `dashboard-server.js`
- `simple-dashboard-server.js`
- `enhanced-cli.js`
- `activity-tracker.js`
- `board-discovery.js`
- `simple-board-discovery.js`

### UI Components
- `ui/` (entire React application)
- `server.js` (UI server)
- `simple-server.js`

### Analytics Data & Templates
- `dashboards/` (analytics outputs)
- `templates/dashboard.html`

### AI/Chatbot Features
- `chatbot.py`
- `langgraf_chatbot/` (entire directory)
- `setup_chatbot.py`
- `web_app.py`
- `requirements.txt`

### Deployment & Infrastructure
- `Dockerfile`
- `openshift/` (Kubernetes manifests)
- `deploy.sh`

### Documentation to Move
- `CHATBOT_README.md`
- `DASHBOARD_GUIDE.md`
- `UI_README.md`
- `ENHANCED-CLI-GUIDE.md`

## Files to Keep in Core Project

### Core Application
- `index.js` (simplified)
- `jira-cli-client.js`
- `jira-client.js`
- `project-selector.js`
- `report-generator.js`
- `manual-input.js`
- `config.js`
- `workflow-commands.js`

### Core Templates
- `templates/weekly-summary.hbs`
- `templates/google-docs.hbs`
- `templates/plain-text.hbs`
- `templates/epic-focused.hbs`

### Core Documentation
- `README.md` (simplified)
- `CLAUDE.md` (updated)
- `HOW_TO_GUIDE.md` (simplified)
- `LICENSE`
- `CHANGELOG.md`

### Configuration & Data
- `package.json` (simplified)
- `.env.example`
- `data/` (Jira exports)
- `reports/` (generated reports)
- Configuration JSON files

## Package.json Changes

### Dependencies to Remove
- `express`
- `socket.io`
- `cors`
- `concurrently`

### Scripts to Remove
- `server`, `ui`, `dev`, `build`
- `dashboard*` commands
- `enhanced*` commands

### Scripts to Keep
- `start`, `report*`, `select`, `input`, `quick`
- `init`, `component`, `workflow` commands