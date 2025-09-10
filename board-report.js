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
        console.error('❌ Could not load board-config.json. Run node simple-board-discovery.js first.');
        process.exit(1);
    }
}

const env = loadEnv();
const boardConfig = loadBoardConfig();

const JIRA_BASE_URL = env.JIRA_BASE_URL || 'https://issues.redhat.com';
const JIRA_API_TOKEN = env.JIRA_API_TOKEN;
const BOARD_ID = boardConfig.boardId;
const BOARD_NAME = boardConfig.boardName;
const PROJECT_KEY = boardConfig.projectKey;

if (!JIRA_API_TOKEN) {
    console.error('❌ JIRA_API_TOKEN not found in .env file');
    process.exit(1);
}

// Calculate date range (last 7 days)
const endDate = new Date();
const startDate = new Date();
startDate.setDate(endDate.getDate() - 7);

const formatDate = (date) => {
    return date.toISOString().split('T')[0];
};

async function makeApiRequest(endpoint) {
    const url = `${JIRA_BASE_URL}/rest/agile/1.0${endpoint}`;
    try {
        const response = await fetch(url, {
            headers: {
                'Authorization': `Bearer ${JIRA_API_TOKEN}`,
                'Accept': 'application/json',
                'Content-Type': 'application/json'
            }
        });
        
        if (!response.ok) {
            throw new Error(`API request failed: ${response.status} ${response.statusText}`);
        }
        
        return await response.json();
    } catch (error) {
        console.error(`❌ API Error: ${error.message}`);
        throw error;
    }
}

async function getBoardIssues() {
    console.log(`🔍 Fetching issues from board: ${BOARD_NAME}`);
    console.log(`📋 Board ID: ${BOARD_ID}`);
    console.log(`📅 Date range: ${formatDate(startDate)} to ${formatDate(endDate)}`);
    console.log(`📅 JQL Filter: updated >= "${formatDate(startDate)}"`);
    console.log('');

    try {
        // Get issues from the board filtered by updated date (last 7 days)
        let allIssues = [];
        let startAt = 0;
        const maxResults = 100;
        let total = 0;

        // JQL to filter by updated date within last 7 days
        const jqlFilter = `updated >= "${formatDate(startDate)}"`;

        do {
            const response = await makeApiRequest(`/board/${BOARD_ID}/issue?startAt=${startAt}&maxResults=${maxResults}&jql=${encodeURIComponent(jqlFilter)}&expand=names,issuelinks`);
            
            if (response.issues) {
                allIssues = allIssues.concat(response.issues);
            }
            
            total = response.total || 0;
            startAt += maxResults;
            
        } while (startAt < total);

        console.log(`✅ Found ${allIssues.length} issues updated in the last 7 days`);
        return allIssues;
        
    } catch (error) {
        console.error('❌ Failed to fetch board issues:', error.message);
        process.exit(1);
    }
}

function categorizeIssues(issues) {
    const completed = [];
    const inProgress = [];
    const toDo = [];
    
    const completedStatuses = ['Done', 'Resolved', 'Closed', 'Complete'];
    const inProgressStatuses = ['In Progress', 'In Review', 'Testing', 'Code Review', 'In Development'];
    
    issues.forEach(issue => {
        const status = issue.fields.status?.name || 'Unknown';
        
        if (completedStatuses.includes(status)) {
            completed.push(issue);
        } else if (inProgressStatuses.includes(status)) {
            inProgress.push(issue);
        } else {
            toDo.push(issue);
        }
    });
    
    return { completed, inProgress, toDo };
}

function organizeByEpics(issues) {
    const epicsMap = new Map();
    const orphanIssues = [];
    
    // First pass: identify epics and collect all issues
    issues.forEach(issue => {
        const issueType = issue.fields.issuetype?.name?.toLowerCase() || '';
        
        if (issueType === 'epic' || issueType === 'feature') {
            // This is an epic/feature
            epicsMap.set(issue.key, {
                epic: issue,
                children: []
            });
        }
    });
    
    // Second pass: organize issues under epics
    issues.forEach(issue => {
        const issueType = issue.fields.issuetype?.name?.toLowerCase() || '';
        
        if (issueType === 'epic' || issueType === 'feature') {
            // Skip epics - already processed
            return;
        }
        
        // Look for parent epic link
        let parentEpicKey = null;
        
        // Check different ways epics can be linked
        if (issue.fields.parent?.key) {
            parentEpicKey = issue.fields.parent.key;
        } else if (issue.fields.epic?.key) {
            parentEpicKey = issue.fields.epic.key;
        } else if (issue.fields.customfield_12311140) {
            // Epic Link field (common custom field)
            parentEpicKey = issue.fields.customfield_12311140;
        } else if (issue.fields.issuelinks) {
            // Check issue links for epic relationships
            for (const link of issue.fields.issuelinks) {
                if (link.type?.name === 'Epic-Story Link' || 
                    link.type?.inward === 'is child of' ||
                    link.type?.outward === 'is parent of') {
                    if (link.outwardIssue?.fields?.issuetype?.name?.toLowerCase() === 'epic') {
                        parentEpicKey = link.outwardIssue.key;
                        break;
                    } else if (link.inwardIssue?.fields?.issuetype?.name?.toLowerCase() === 'epic') {
                        parentEpicKey = link.inwardIssue.key;
                        break;
                    }
                }
            }
        }
        
        if (parentEpicKey && epicsMap.has(parentEpicKey)) {
            // Add to epic's children
            epicsMap.get(parentEpicKey).children.push(issue);
        } else {
            // No parent epic found, treat as orphan
            orphanIssues.push(issue);
        }
    });
    
    return {
        epicsMap,
        orphanIssues
    };
}

function formatIssueWithEpicInfo(issue, sectionTitle) {
    const key = issue.key;
    const summary = issue.fields.summary;
    const issueType = issue.fields.issuetype?.name || 'Unknown';
    const assignee = issue.fields.assignee?.displayName || 'Unassigned';
    const updated = new Date(issue.fields.updated).toLocaleDateString();
    const status = issue.fields.status?.name || 'Unknown';
    
    let content = `- [${key}](${JIRA_BASE_URL}/browse/${key}) - ${summary}\n`;
    
    // Check for Epic link information
    let epicInfo = '';
    
    // Check different ways epics can be linked
    if (issue.fields.parent?.key) {
        const parentKey = issue.fields.parent.key;
        const parentSummary = issue.fields.parent.fields?.summary || '';
        epicInfo = `Epic: [${parentKey}](${JIRA_BASE_URL}/browse/${parentKey}) - ${parentSummary}`;
    } else if (issue.fields.epic?.key) {
        const epicKey = issue.fields.epic.key;
        const epicTitle = issue.fields.epic.name || issue.fields.epic.summary || '';
        if (epicTitle) {
            epicInfo = `Epic: [${epicKey}](${JIRA_BASE_URL}/browse/${epicKey}) - ${epicTitle}`;
        } else {
            epicInfo = `Epic: [${epicKey}](${JIRA_BASE_URL}/browse/${epicKey})`;
        }
    } else if (issue.fields.customfield_12311140) {
        const epicKey = issue.fields.customfield_12311140;
        epicInfo = `Epic: [${epicKey}](${JIRA_BASE_URL}/browse/${epicKey})`;
    } else if (issue.fields.issuelinks) {
        // Check issue links for epic relationships
        for (const link of issue.fields.issuelinks) {
            if (link.type?.name === 'Epic-Story Link' || 
                link.type?.inward === 'is child of' ||
                link.type?.outward === 'is parent of') {
                if (link.outwardIssue?.fields?.issuetype?.name?.toLowerCase() === 'epic') {
                    const epicKey = link.outwardIssue.key;
                    const epicSummary = link.outwardIssue.fields?.summary || '';
                    epicInfo = `Epic: [${epicKey}](${JIRA_BASE_URL}/browse/${epicKey}) - ${epicSummary}`;
                    break;
                } else if (link.inwardIssue?.fields?.issuetype?.name?.toLowerCase() === 'epic') {
                    const epicKey = link.inwardIssue.key;
                    const epicSummary = link.inwardIssue.fields?.summary || '';
                    epicInfo = `Epic: [${epicKey}](${JIRA_BASE_URL}/browse/${epicKey}) - ${epicSummary}`;
                    break;
                }
            }
        }
    }
    
    // Add issue details
    content += `  *${issueType} | ${assignee} | `;
    if (sectionTitle.includes('Progress')) {
        content += `Status: ${status}*\n`;
    } else {
        content += `${updated}*\n`;
    }
    
    // Add Epic info if found
    if (epicInfo) {
        content += `  *${epicInfo}*\n`;
    }
    
    return content;
}

function generateReport(issues, categories) {
    const { completed, inProgress, toDo } = categories;
    const dateStr = formatDate(new Date());
    
    // Organize issues by Epic relationships
    const { epicsMap, orphanIssues } = organizeByEpics(issues);
    
    let report = `# Kanban Board Report: ${BOARD_NAME}\n`;
    report += `## Period: ${formatDate(startDate)} to ${formatDate(endDate)}\n\n`;
    
    // Summary metrics
    report += `## 1.0 Board Performance Metrics\n\n`;
    report += `### 1.1 Issue Summary\n`;
    report += `- **Board**: ${BOARD_NAME} (ID: ${BOARD_ID})\n`;
    report += `- **Total Issues**: ${issues.length} (updated in last 7 days)\n`;
    report += `- **Completed**: ${completed.length} issues\n`;
    report += `- **In Progress**: ${inProgress.length} issues\n`;
    report += `- **To Do**: ${toDo.length} issues\n`;
    
    // Velocity calculation
    const velocity = completed.length;
    let velocityTrend = 'Normal';
    if (velocity > 20) velocityTrend = 'High';
    else if (velocity < 5) velocityTrend = 'Low';
    
    report += `### 1.2 Team Velocity\n`;
    report += `- **Weekly Throughput**: ${velocity} items\n`;
    report += `- **Velocity Trend**: ${velocityTrend}\n`;
    report += `- **Board Focus**: Kanban flow optimization\n`;
    report += `- **Epic Links**: Epic associations shown where available\n\n`;
    
    // Completed work with Epic links
    if (completed.length > 0) {
        report += `## 2.0 Completed Work (${completed.length} items)\n\n`;
        completed.slice(0, 20).forEach(issue => {
            report += formatIssueWithEpicInfo(issue, '2.0 Completed Work');
        });
        
        if (completed.length > 20) {
            report += `\n*... and ${completed.length - 20} more completed items*\n`;
        }
        report += '\n';
    }
    
    // Work in progress with Epic links
    if (inProgress.length > 0) {
        report += `## 3.0 Work In Progress (${inProgress.length} items)\n\n`;
        inProgress.forEach(issue => {
            report += formatIssueWithEpicInfo(issue, '3.0 Work In Progress');
        });
        report += '\n';
    }
    
    // To Do items with Epic links
    if (toDo.length > 0) {
        report += `## 3.1 Upcoming Work (${toDo.length} items)\n\n`;
        toDo.forEach(issue => {
            report += formatIssueWithEpicInfo(issue, '3.1 Upcoming Work');
        });
        report += '\n';
    }
    
    // Issue type breakdown
    const issueTypes = {};
    issues.forEach(issue => {
        const type = issue.fields.issuetype?.name || 'Unknown';
        issueTypes[type] = (issueTypes[type] || 0) + 1;
    });
    
    report += `## 4.0 Board Insights\n\n`;
    report += `### 4.1 Issue Types Distribution\n`;
    Object.entries(issueTypes)
        .sort(([,a], [,b]) => b - a)
        .forEach(([type, count]) => {
            report += `- **${type}**: ${count} issues\n`;
        });
    report += '\n';
    
    // Team distribution
    const assignees = {};
    issues.forEach(issue => {
        const assignee = issue.fields.assignee?.displayName || 'Unassigned';
        assignees[assignee] = (assignees[assignee] || 0) + 1;
    });
    
    report += `### 4.2 Team Distribution\n`;
    Object.entries(assignees)
        .sort(([,a], [,b]) => b - a)
        .slice(0, 10)
        .forEach(([assignee, count]) => {
            report += `- **${assignee}**: ${count} issues\n`;
        });
    report += '\n';
    
    report += `---\n\n`;
    report += `*Report generated on ${dateStr} using Jira Board Reporter*\n`;
    report += `*Board: ${BOARD_NAME} | ID: ${BOARD_ID} | Project: ${PROJECT_KEY}*\n`;
    
    return report;
}

async function generateBoardReport() {
    console.log('🚀 Jira Board Report Generator');
    console.log('===============================\n');
    
    try {
        // Fetch issues from the specific board
        const issues = await getBoardIssues();
        
        if (issues.length === 0) {
            console.log('❌ No issues found on this board');
            return;
        }
        
        console.log(`✅ Found ${issues.length} issues on the board\n`);
        
        // Categorize issues
        const categories = categorizeIssues(issues);
        
        console.log(`📊 Issue Categories:`);
        console.log(`   Completed: ${categories.completed.length}`);
        console.log(`   In Progress: ${categories.inProgress.length}`);
        console.log(`   To Do: ${categories.toDo.length}\n`);
        
        console.log(`⚡ Board Velocity: ${categories.completed.length} items completed\n`);
        
        // Generate report
        const report = generateReport(issues, categories);
        
        // Create output directories
        if (!fs.existsSync('reports')) {
            fs.mkdirSync('reports');
        }
        if (!fs.existsSync('reports/markdown')) {
            fs.mkdirSync('reports/markdown');
        }
        if (!fs.existsSync('data')) {
            fs.mkdirSync('data');
        }
        
        // Save report
        const dateStr = formatDate(new Date());
        const reportFilename = `reports/markdown/board-report-${BOARD_ID}-${dateStr}.md`;
        fs.writeFileSync(reportFilename, report);
        
        // Save raw data
        const dataFilename = `data/board-data-${BOARD_ID}-${dateStr}.json`;
        fs.writeFileSync(dataFilename, JSON.stringify({
            board: {
                id: BOARD_ID,
                name: BOARD_NAME,
                project: PROJECT_KEY
            },
            issues: issues,
            categories: categories,
            reportDate: dateStr
        }, null, 2));
        
        console.log('🎉 Board Report Generation Complete!');
        console.log('===================================');
        console.log(`📄 Report: ${reportFilename}`);
        console.log(`📊 Data: ${dataFilename}`);
        
    } catch (error) {
        console.error('❌ Report generation failed:', error.message);
        process.exit(1);
    }
}

// Run the report generator
generateBoardReport();