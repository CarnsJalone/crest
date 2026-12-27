import type { components } from './schema';

/** Friendly names for the generated OpenAPI types; the single place the schema is aliased. */
type S = components['schemas'];

export type Profile = S['ProfileOut'];
export type Support = S['SupportOut'];
export type SupportUpdate = S['SupportUpdate'];
export type Contact = S['ContactOut'];
export type ContactIn = S['ContactIn'];
export type ContactUpdate = S['ContactUpdate'];
export type Deployment = S['DeploymentOut'];
export type Note = S['NoteOut'];
export type Notes = S['NotesOut'];
export type NoteUpdate = S['NoteUpdate'];
export type SessionNote = S['SessionNoteOut'];
export type SessionNoteIn = S['SessionNoteIn'];
export type Greeting = S['GreetingOut'];
export type Swell = S['SwellOut'];
export type SwellList = S['SwellsOut'];
export type SwellDetail = S['SwellDetail'];
export type Break = S['BreakOut'];
export type BreakDetail = S['BreakDetail'];
export type BreakType = S['BreakType'];
export type GameId = S['GameId'];
export type BreakStep = S['StepOut'];
export type BreakRun = S['BreakRunOut'];
export type BreakTypeInfo = S['BreakTypeOut'];
export type CheckBack = S['CheckBackOut'];
export type RandomPick = S['RandomPick'];
export type Principle = S['PrincipleOut'];
export type PrincipleScope = S['PrincipleScope'];

export type Session = S['SessionOut'];
export type OpenSession = S['OpenSessionOut'];
export type SessionStart = S['SessionStart'];
export type SessionUpdate = S['SessionUpdate'];
export type StillRiding = S['StillRidingIn'];
export type SessionEvent = S['EventOut'];
export type NewEvent = S['EventIn'];
export type Slip = S['SlipIn'];

export type Summary = S['SummaryOut'];
export type RangeCounts = S['RangeCounts'];
export type Trend = S['TrendOut'];
export type TrendBucket = S['TrendBucket'];
export type Outcomes = S['OutcomesOut'];
export type Heatmap = S['HeatmapOut'];
export type Hourly = S['HourlyOut'];
export type Crest = S['CrestOut'];
export type Rates = S['RatesOut'];
export type ItemRate = S['ItemRate'];
export type History = S['HistoryOut'];
export type HistoryItem = S['HistoryItem'];

export type Bucket = Trend['bucket'];

/** Common stats query: inclusive ISO dates (`yyyy-mm-dd`); omitted = last 90 days. */
export interface DateRangeQuery {
  from?: string;
  to?: string;
}

export interface HistoryQuery extends DateRangeQuery {
  kind?: 'craving' | 'ok_checkin';
  cursor?: string;
  limit?: number;
}

export type ShapeOverview = S['ShapeOverview'];
export type ShapeItem = S['ShapeItem'];
export type ShapeIssue = S['ShapeIssue'];
export type ShapePreview = S['PreviewOut'];
export type ShapeExport = S['ExportOut'];
export type ShapeKind = 'swell' | 'break' | 'principle';

export type IntegrationKind = S['KindOut'];
export type Integration = S['IntegrationOut'];
export type IntegrationTest = S['TestOut'];
export type PushConfig = S['PushConfigOut'];
export type PushSubscriptionInfo = S['PushSubscriptionOut'];

export type AuthStatus = S['AuthStatusOut'];
export type ProviderButton = S['ProviderButton'];
export type Me = S['MeOut'];
export type MeUpdate = S['MeUpdate'];
export type Identity = S['IdentityOut'];
export type Device = S['DeviceOut'];
export type User = S['UserOut'];
export type UserCreate = S['UserCreate'];
export type UserUpdate = S['UserUpdate'];
export type UserRole = S['UserRole'];
export type AuthProvider = S['ProviderOut'];
export type ProviderDiscovery = S['DiscoverOut'];
