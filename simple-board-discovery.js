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

const env = loadEnv();
const JIRA_BASE_URL = env.JIRA_BASE_URL || 'https://issues.redhat.com';
const JIRA_API_TOKEN = env.JIRA_API_TOKEN;
const PROJECT_KEY = env.JIRA_PROJECT_KEYS || 'OCM';

if (!JIRA_API_TOKEN) {
    console.error('❌ JIRA_API_TOKEN not found in .env file');
    process.exit(1);
}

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

async function discoverBoards() {
    console.log('🔍 Discovering boards for project:', PROJECT_KEY);
    console.log('=====================================\n');

    try {
        // Get all boards for the project
        const boardsResponse = await makeApiRequest(`/board?projectKeyOrId=${PROJECT_KEY}&maxResults=100`);
        
        if (!boardsResponse.values || boardsResponse.values.length === 0) {
            console.log('❌ No boards found for project:', PROJECT_KEY);
            return;
        }

        console.log(`📋 Found ${boardsResponse.values.length} board(s):\n`);
        
        const kanbanBoards = [];
        const allBoards = [];
        
        boardsResponse.values.forEach((board, index) => {
            const boardInfo = {
                id: board.id,
                name: board.name,
                type: board.type,
                index: index + 1
            };
            
            allBoards.push(boardInfo);
            
            if (board.type === 'kanban') {
                kanbanBoards.push(boardInfo);
            }
            
            const emoji = board.type === 'kanban' ? '📋' : '🏃';
            console.log(`${emoji} ${index + 1}. ${board.name}`);
            console.log(`   ID: ${board.id} | Type: ${board.type}`);
            if (board.location && board.location.displayName) {
                console.log(`   Location: ${board.location.displayName}`);
            }
            console.log('');
        });

        // Show Kanban-specific options
        if (kanbanBoards.length > 0) {
            console.log('\n🎯 KANBAN BOARDS ONLY:');
            console.log('=====================');
            kanbanBoards.forEach(board => {
                console.log(`📋 ${board.index}. ${board.name} (ID: ${board.id})`);
            });
        } else {
            console.log('\n⚠️  No Kanban boards found. Showing all board types.');
        }

        // Save board selection template
        const boardSelection = {
            project: PROJECT_KEY,
            availableBoards: allBoards,
            kanbanBoards: kanbanBoards,
            lastUpdated: new Date().toISOString()
        };

        fs.writeFileSync('board-options.json', JSON.stringify(boardSelection, null, 2));
        console.log('\n💾 Board options saved to: board-options.json');
        
        // Generate example commands
        console.log('\n🚀 TO USE A SPECIFIC BOARD:');
        console.log('==========================');
        
        if (allBoards.length > 0) {
            const exampleBoard = kanbanBoards.length > 0 ? kanbanBoards[0] : allBoards[0];
            console.log(`\n📋 Example for board "${exampleBoard.name}":`);
            console.log(`   Board ID: ${exampleBoard.id}`);
            console.log(`   \n   1. Select this board:`);
            console.log(`   echo '{"boardId": "${exampleBoard.id}", "boardName": "${exampleBoard.name}", "projectKey": "${PROJECT_KEY}"}' > board-config.json`);
            console.log(`   \n   2. Generate focused report:`);
            console.log(`   node board-report.js`);
        }

        console.log('\n💡 Choose a board by entering its number:');
        allBoards.forEach(board => {
            console.log(`   ${board.index} = Board ID ${board.id} (${board.type})`);
        });

    } catch (error) {
        console.error('❌ Failed to discover boards:', error.message);
        process.exit(1);
    }
}

// Run board discovery
discoverBoards();