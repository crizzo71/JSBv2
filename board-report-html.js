#!/usr/bin/env node

import fs from 'fs';

// Load environment variables manually
function loadEnv() {
    try {
        const envContent = fs.readFileSync('.env', 'utf8');
        const envVars = {};
        
        envContent.split('\n').forEach(line => {
            const [key, ...valueParts] = line.split('=');
            if (key && valueParts.length > 0) {
                envVars[key.trim()] = valueParts.join('=').trim();
            }
        });
        
        return envVars;
    } catch (error) {
        console.error('❌ Could not load .env file');
        process.exit(1);
    }
}

// Load board configuration
function loadBoardConfig() {
    try {
        const configContent = fs.readFileSync('board-config.json', 'utf8');
        return JSON.parse(configContent);
    } catch (error) {
        console.error('❌ Could not load board-config.json');
        process.exit(1);
    }
}

// Load board data
function loadBoardData() {
    try {
        const dateStr = new Date().toISOString().split('T')[0];
        const boardConfig = loadBoardConfig();
        const dataFile = `data/board-data-${boardConfig.boardId}-${dateStr}.json`;
        const dataContent = fs.readFileSync(dataFile, 'utf8');
        return JSON.parse(dataContent);
    } catch (error) {
        console.error('❌ Could not load board data. Run node board-report.js first.');
        process.exit(1);
    }
}

const env = loadEnv();
const boardData = loadBoardData();
const JIRA_BASE_URL = env.JIRA_BASE_URL || 'https://issues.redhat.com';

function getEpicInfo(issue) {
    let epicInfo = '';
    
    // Check different ways epics can be linked
    if (issue.fields.parent?.key) {
        const parentKey = issue.fields.parent.key;
        const parentSummary = issue.fields.parent.fields?.summary || '';
        epicInfo = `Epic: <a href="${JIRA_BASE_URL}/browse/${parentKey}" target="_blank">${parentKey}</a> - ${parentSummary}`;
    } else if (issue.fields.epic?.key) {
        const epicKey = issue.fields.epic.key;
        const epicTitle = issue.fields.epic.name || issue.fields.epic.summary || '';
        if (epicTitle) {
            epicInfo = `Epic: <a href="${JIRA_BASE_URL}/browse/${epicKey}" target="_blank">${epicKey}</a> - ${epicTitle}`;
        } else {
            epicInfo = `Epic: <a href="${JIRA_BASE_URL}/browse/${epicKey}" target="_blank">${epicKey}</a>`;
        }
    } else if (issue.fields.customfield_12311140) {
        const epicKey = issue.fields.customfield_12311140;
        epicInfo = `Epic: <a href="${JIRA_BASE_URL}/browse/${epicKey}" target="_blank">${epicKey}</a>`;
    } else if (issue.fields.issuelinks) {
        // Check issue links for epic relationships
        for (const link of issue.fields.issuelinks) {
            if (link.type?.name === 'Epic-Story Link' || 
                link.type?.inward === 'is child of' ||
                link.type?.outward === 'is parent of') {
                if (link.outwardIssue?.fields?.issuetype?.name?.toLowerCase() === 'epic') {
                    const epicKey = link.outwardIssue.key;
                    const epicSummary = link.outwardIssue.fields?.summary || '';
                    epicInfo = `Epic: <a href="${JIRA_BASE_URL}/browse/${epicKey}" target="_blank">${epicKey}</a> - ${epicSummary}`;
                    break;
                } else if (link.inwardIssue?.fields?.issuetype?.name?.toLowerCase() === 'epic') {
                    const epicKey = link.inwardIssue.key;
                    const epicSummary = link.inwardIssue.fields?.summary || '';
                    epicInfo = `Epic: <a href="${JIRA_BASE_URL}/browse/${epicKey}" target="_blank">${epicKey}</a> - ${epicSummary}`;
                    break;
                }
            }
        }
    }
    
    return epicInfo;
}

function generateGoogleDocsHTML() {
    const { board, issues, categories } = boardData;
    const { completed, inProgress, toDo } = categories;
    const dateStr = new Date().toLocaleDateString();
    
    let html = `<!DOCTYPE html>
<html>
<head>
    <meta charset="UTF-8">
    <title>Kanban Board Report: ${board.name}</title>
    <style>
        body {
            font-family: 'Google Sans', Arial, sans-serif;
            line-height: 1.6;
            color: #202124;
            max-width: 800px;
            margin: 0 auto;
            padding: 20px;
            background-color: #ffffff;
        }
        
        h1 {
            color: #1a73e8;
            border-bottom: 3px solid #1a73e8;
            padding-bottom: 10px;
            font-size: 28px;
            margin-bottom: 20px;
        }
        
        h2 {
            color: #1967d2;
            font-size: 22px;
            margin-top: 30px;
            margin-bottom: 15px;
            border-left: 4px solid #4285f4;
            padding-left: 15px;
        }
        
        h3 {
            color: #137333;
            font-size: 18px;
            margin-top: 25px;
            margin-bottom: 10px;
        }
        
        .metrics-grid {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
            gap: 15px;
            margin: 20px 0;
        }
        
        .metric-card {
            background: #f8f9fa;
            border: 1px solid #dadce0;
            border-radius: 8px;
            padding: 15px;
            text-align: center;
        }
        
        .metric-number {
            font-size: 24px;
            font-weight: bold;
            color: #1a73e8;
        }
        
        .metric-label {
            font-size: 14px;
            color: #5f6368;
            margin-top: 5px;
        }
        
        .velocity-high {
            background: #e8f5e8;
            color: #137333;
            padding: 4px 8px;
            border-radius: 4px;
            font-weight: bold;
        }
        
        .velocity-normal {
            background: #fff3e0;
            color: #e8710a;
            padding: 4px 8px;
            border-radius: 4px;
            font-weight: bold;
        }
        
        .velocity-low {
            background: #fce8e6;
            color: #d93025;
            padding: 4px 8px;
            border-radius: 4px;
            font-weight: bold;
        }
        
        .issue-list {
            margin: 15px 0;
        }
        
        .issue-item {
            margin: 8px 0;
            padding: 10px;
            background: #f8f9fa;
            border-left: 4px solid #34a853;
            border-radius: 4px;
        }
        
        .issue-progress {
            border-left-color: #fbbc04;
        }
        
        .issue-todo {
            border-left-color: #ea4335;
        }
        
        .issue-link {
            color: #1a73e8;
            text-decoration: none;
            font-weight: bold;
        }
        
        .issue-link:hover {
            text-decoration: underline;
        }
        
        .issue-meta {
            color: #5f6368;
            font-size: 14px;
            margin-top: 5px;
            font-style: italic;
        }
        
        .summary-table {
            width: 100%;
            border-collapse: collapse;
            margin: 20px 0;
            background: white;
            box-shadow: 0 1px 3px rgba(0,0,0,0.1);
            border-radius: 8px;
            overflow: hidden;
        }
        
        .summary-table th {
            background: #1a73e8;
            color: white;
            padding: 12px;
            text-align: left;
            font-weight: 500;
        }
        
        .summary-table td {
            padding: 10px 12px;
            border-bottom: 1px solid #dadce0;
        }
        
        .summary-table tr:hover {
            background: #f8f9fa;
        }
        
        .board-header {
            background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
            color: white;
            padding: 20px;
            border-radius: 8px;
            margin-bottom: 30px;
            text-align: center;
        }
        
        .board-title {
            font-size: 24px;
            font-weight: bold;
            margin-bottom: 10px;
        }
        
        .board-subtitle {
            font-size: 16px;
            opacity: 0.9;
        }
        
        .highlight-section {
            background: #e3f2fd;
            border: 1px solid #bbdefb;
            border-radius: 8px;
            padding: 20px;
            margin: 20px 0;
        }
        
        .footer {
            margin-top: 40px;
            padding-top: 20px;
            border-top: 2px solid #dadce0;
            text-align: center;
            color: #5f6368;
            font-size: 14px;
        }
        
        @media print {
            body { margin: 0; padding: 15px; }
            .board-header { background: #1a73e8 !important; }
        }
    </style>
</head>
<body>
    
    <div class="board-header">
        <div class="board-title">${board.name}</div>
        <div class="board-subtitle">Kanban Board Report | ${dateStr}</div>
    </div>

    <h2>📊 Performance Overview</h2>
    
    <div class="metrics-grid">
        <div class="metric-card">
            <div class="metric-number">${issues.length}</div>
            <div class="metric-label">Total Issues</div>
        </div>
        <div class="metric-card">
            <div class="metric-number">${completed.length}</div>
            <div class="metric-label">Completed</div>
        </div>
        <div class="metric-card">
            <div class="metric-number">${inProgress.length}</div>
            <div class="metric-label">In Progress</div>
        </div>
        <div class="metric-card">
            <div class="metric-number">${toDo.length}</div>
            <div class="metric-label">To Do</div>
        </div>
    </div>

    <div class="highlight-section">
        <h3>⚡ Team Velocity</h3>
        <p><strong>Weekly Throughput:</strong> ${completed.length} items completed</p>
        <p><strong>Velocity Trend:</strong> <span class="${completed.length > 20 ? 'velocity-high' : completed.length > 5 ? 'velocity-normal' : 'velocity-low'}">${completed.length > 20 ? 'High' : completed.length > 5 ? 'Normal' : 'Low'}</span></p>
        <p><strong>Board Focus:</strong> Kanban flow optimization</p>
    </div>
`;

    // Completed work section
    if (completed.length > 0) {
        html += `
    <h2>✅ Completed Work (${completed.length} items)</h2>
    <div class="issue-list">`;
        
        completed.slice(0, 20).forEach(issue => {
            const key = issue.key;
            const summary = issue.fields.summary || 'No summary';
            const issueType = issue.fields.issuetype?.name || 'Unknown';
            const assignee = issue.fields.assignee?.displayName || 'Unassigned';
            const updated = new Date(issue.fields.updated).toLocaleDateString();
            const epicInfo = getEpicInfo(issue);
            
            html += `
        <div class="issue-item">
            <div>
                <a href="${JIRA_BASE_URL}/browse/${key}" class="issue-link" target="_blank">${key}</a> - ${summary}
            </div>
            <div class="issue-meta">${issueType} | ${assignee} | ${updated}</div>`;
            
            if (epicInfo) {
                html += `
            <div class="issue-meta" style="color: #1967d2; font-weight: 500;">${epicInfo}</div>`;
            }
            
            html += `
        </div>`;
        });
        
        if (completed.length > 20) {
            html += `
        <div class="issue-item" style="text-align: center; font-style: italic; color: #5f6368;">
            ... and ${completed.length - 20} more completed items
        </div>`;
        }
        
        html += `
    </div>`;
    }

    // Work in progress section
    if (inProgress.length > 0) {
        html += `
    <h2>🔄 Work In Progress (${inProgress.length} items)</h2>
    <div class="issue-list">`;
        
        inProgress.forEach(issue => {
            const key = issue.key;
            const summary = issue.fields.summary || 'No summary';
            const issueType = issue.fields.issuetype?.name || 'Unknown';
            const assignee = issue.fields.assignee?.displayName || 'Unassigned';
            const status = issue.fields.status?.name || 'Unknown';
            const epicInfo = getEpicInfo(issue);
            
            html += `
        <div class="issue-item issue-progress">
            <div>
                <a href="${JIRA_BASE_URL}/browse/${key}" class="issue-link" target="_blank">${key}</a> - ${summary}
            </div>
            <div class="issue-meta">${issueType} | ${assignee} | Status: ${status}</div>`;
            
            if (epicInfo) {
                html += `
            <div class="issue-meta" style="color: #1967d2; font-weight: 500;">${epicInfo}</div>`;
            }
            
            html += `
        </div>`;
        });
        
        html += `
    </div>`;
    }

    // Issue types and team distribution
    const issueTypes = {};
    const assignees = {};
    
    issues.forEach(issue => {
        const type = issue.fields.issuetype?.name || 'Unknown';
        issueTypes[type] = (issueTypes[type] || 0) + 1;
        
        const assignee = issue.fields.assignee?.displayName || 'Unassigned';
        assignees[assignee] = (assignees[assignee] || 0) + 1;
    });

    html += `
    <h2>📈 Board Analytics</h2>
    
    <h3>Issue Types Distribution</h3>
    <table class="summary-table">
        <thead>
            <tr>
                <th>Issue Type</th>
                <th>Count</th>
                <th>Percentage</th>
            </tr>
        </thead>
        <tbody>`;
    
    Object.entries(issueTypes)
        .sort(([,a], [,b]) => b - a)
        .forEach(([type, count]) => {
            const percentage = ((count / issues.length) * 100).toFixed(1);
            html += `
            <tr>
                <td><strong>${type}</strong></td>
                <td>${count}</td>
                <td>${percentage}%</td>
            </tr>`;
        });
    
    html += `
        </tbody>
    </table>
    
    <h3>Team Distribution</h3>
    <table class="summary-table">
        <thead>
            <tr>
                <th>Team Member</th>
                <th>Assigned Issues</th>
                <th>Workload %</th>
            </tr>
        </thead>
        <tbody>`;
    
    Object.entries(assignees)
        .sort(([,a], [,b]) => b - a)
        .slice(0, 10)
        .forEach(([assignee, count]) => {
            const percentage = ((count / issues.length) * 100).toFixed(1);
            html += `
            <tr>
                <td><strong>${assignee}</strong></td>
                <td>${count}</td>
                <td>${percentage}%</td>
            </tr>`;
        });
    
    html += `
        </tbody>
    </table>

    <div class="footer">
        <p><strong>Report generated on ${dateStr}</strong></p>
        <p>Board: ${board.name} | ID: ${board.id} | Project: ${board.project}</p>
        <p>Generated using Jira Board Reporter</p>
    </div>

</body>
</html>`;

    return html;
}

async function createGoogleDocsReport() {
    console.log('🎨 Creating Google Docs friendly HTML report...');
    
    try {
        const html = generateGoogleDocsHTML();
        
        // Create output directory
        if (!fs.existsSync('reports/google-docs')) {
            fs.mkdirSync('reports/google-docs', { recursive: true });
        }
        
        // Save HTML report
        const boardConfig = loadBoardConfig();
        const dateStr = new Date().toISOString().split('T')[0];
        const htmlFilename = `reports/google-docs/board-report-${boardConfig.boardId}-${dateStr}.html`;
        
        fs.writeFileSync(htmlFilename, html);
        
        console.log('✅ Google Docs HTML report created!');
        console.log('=====================================');
        console.log(`📄 HTML Report: ${htmlFilename}`);
        console.log('');
        console.log('📋 How to use in Google Docs:');
        console.log('1. Open the HTML file in your browser');
        console.log('2. Select all content (Cmd+A / Ctrl+A)');
        console.log('3. Copy (Cmd+C / Ctrl+C)');
        console.log('4. Paste into Google Docs');
        console.log('5. Formatting and links will be preserved!');
        
        return htmlFilename;
        
    } catch (error) {
        console.error('❌ Failed to create Google Docs report:', error.message);
        process.exit(1);
    }
}

// Run the HTML report generator
createGoogleDocsReport();