// What the broken links views need from the feature.

export interface BrokenLinksHost {
	readonly isLoaded: boolean;
	showAliasesPanel(): boolean;
	isSuggestionIgnored(targetKey: string, notePath: string): boolean;
	isTargetIgnored(targetKey: string): boolean;
	ignoreSuggestion(targetKey: string, notePath: string): Promise<void>;
	ignoreTarget(targetKey: string): Promise<void>;
	restoreSuggestion(targetKey: string, notePath: string): Promise<void>;
	restoreTarget(targetKey: string): Promise<void>;
	restoreAll(): Promise<void>;
	listIgnored(): { targets: string[]; suggestions: Array<{ targetKey: string; notePath: string }> };
	ignoredCount(): number;
	openAllAliases(): Promise<void>;
}

export const OFF_MESSAGE = 'Turn on broken links in the Better Tabs and Notes settings to use this.';
