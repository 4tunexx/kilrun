import {
  getActiveMissions,
  getMatchStats,
  getModeStatsBundle,
  getMyRankedStats,
  getSessionUser,
  getStatsSummary,
  getStoreItems,
} from '@/lib/actions';
import {
  adminListCases,
  adminListUserCaseGrants,
  adminSearchAssetsForCase,
  adminSearchStoreItemsForCase,
} from '@/lib/admin-case-actions';
import {
  adminGetClan,
  adminListClans,
} from '@/lib/admin-clan-actions';
import {
  adminGetDashboardOverview,
} from '@/lib/admin-dashboard';
import {
  adminGetDashboardInsights,
} from '@/lib/admin-dashboard-insights';
import {
  adminGetSchemaSyncStatus,
} from '@/lib/admin-db-sync';
import {
  adminListPulsarDevices,
  adminListPulsarEvents,
} from '@/lib/admin-pulsar-actions';
import {
  adminGetMatchLog,
  adminListMatchLogs,
  adminListReports,
} from '@/lib/admin-report-actions';
import {
  getAnnouncementCarouselItems,
} from '@/lib/announcement-carousel-actions';
import {
  adminGetAssetShopListing,
  adminListAssets,
} from '@/lib/asset-admin-actions';
import {
  adminListAuditLogs,
} from '@/lib/audit';
import {
  adminListBoosterEmoteItems,
  getChatStyles,
  getEmotesBySku,
  getMyActiveBoosters,
  getMyEmotes,
  getUserFlair,
} from '@/lib/booster-actions';
import {
  adminListBundles,
  getShopBundles,
} from '@/lib/bundle-actions';
import {
  getAvailableCases,
} from '@/lib/case-actions';
import {
  getClanLeaderboard,
  getJoinRequests,
  getMyClan,
} from '@/lib/clan-actions';
import {
  getIncomingChallenges,
  getMyClanLobby,
} from '@/lib/clan-lobby-actions';
import {
  getGameProgression,
  getPowerDefinitionsForMenu,
} from '@/lib/game-progression-actions';
import {
  getGameServers,
} from '@/lib/game-server-actions';
import {
  getHordeConfig,
  listHordeSkins,
} from '@/lib/horde-config-actions';
import {
  getMyHordeLevel,
} from '@/lib/horde-progress-actions';
import {
  getMyOutfits,
} from '@/lib/inventory-actions';
import {
  adminListLiveMatches,
} from '@/lib/live-match-actions';
import {
  getMyAbandonCooldown,
} from '@/lib/match-abandon-actions';
import {
  getMyParty,
  getPartyInviteCandidates,
} from '@/lib/party-actions';
import {
  adminListPowerups,
  getMyPowerupAccess,
  getMyPowerups,
  getShopPowerups,
} from '@/lib/powerup-actions';
import {
  adminListAchievements,
  adminListBadges,
  adminListMissionTemplates,
  getGlobalChat,
  getLivePlayerState,
  getPlayerAchievements,
  getPlayerBadges,
  getSiteSettings,
} from '@/lib/progression-actions';
import {
  getProfileComments,
  getPublicProfile,
  getPublicProfileSummary,
} from '@/lib/public-profile-actions';
import {
  getMyPulsarStatus,
} from '@/lib/pulsar-actions';
import {
  getRequirementCatalog,
  getRequirementCatalogAdmin,
} from '@/lib/requirement-actions';
import {
  getMyShowcaseEditor,
} from '@/lib/showcase-actions';
import {
  adminGetAllStoreItems,
  adminGetSlotPacks,
  adminGetUserDetail,
  adminListGuides,
  adminListNewsPosts,
  adminListTickets,
  adminListUsers,
  getAvailableSlotPacks,
  getConversations,
  getCurrentUserProfile,
  getForumPosts,
  getForumReplies,
  getFriendRequests,
  getFriends,
  getGuides,
  getLeaderboard,
  getMyEquippedSkinAttachments,
  getMyFriendshipMap,
  getMyInventory,
  getMyInventorySlots,
  getMyProfileActivity,
  getMySupportTickets,
  getNewsPost,
  getNewsPosts,
  getNotifications,
  getOutgoingFriendRequests,
  getPromotedStoreItems,
  getThreadWith,
  getUserBrief,
  searchPlayers,
} from '@/lib/social-actions';

/** Reads the browser may ask for together. Only things that check who is asking, and only reads. */
export const readers = {
  adminGetAllStoreItems,
  adminGetAssetShopListing,
  adminGetClan,
  adminGetDashboardInsights,
  adminGetDashboardOverview,
  adminGetMatchLog,
  adminGetSchemaSyncStatus,
  adminGetSlotPacks,
  adminGetUserDetail,
  adminListAchievements,
  adminListAssets,
  adminListAuditLogs,
  adminListBadges,
  adminListBoosterEmoteItems,
  adminListBundles,
  adminListCases,
  adminListClans,
  adminListGuides,
  adminListLiveMatches,
  adminListMatchLogs,
  adminListMissionTemplates,
  adminListNewsPosts,
  adminListPowerups,
  adminListPulsarDevices,
  adminListPulsarEvents,
  adminListReports,
  adminListTickets,
  adminListUserCaseGrants,
  adminListUsers,
  adminSearchAssetsForCase,
  adminSearchStoreItemsForCase,
  getActiveMissions,
  getAnnouncementCarouselItems,
  getAvailableCases,
  getAvailableSlotPacks,
  getChatStyles,
  getClanLeaderboard,
  getConversations,
  getCurrentUserProfile,
  getEmotesBySku,
  getForumPosts,
  getForumReplies,
  getFriendRequests,
  getFriends,
  getGameProgression,
  getGameServers,
  getGlobalChat,
  getGuides,
  getHordeConfig,
  getIncomingChallenges,
  getJoinRequests,
  getLeaderboard,
  getLivePlayerState,
  getMatchStats,
  getModeStatsBundle,
  getMyAbandonCooldown,
  getMyActiveBoosters,
  getMyClan,
  getMyClanLobby,
  getMyEmotes,
  getMyEquippedSkinAttachments,
  getMyFriendshipMap,
  getMyHordeLevel,
  getMyInventory,
  getMyInventorySlots,
  getMyOutfits,
  getMyParty,
  getMyPowerupAccess,
  getMyPowerups,
  getMyProfileActivity,
  getMyPulsarStatus,
  getMyRankedStats,
  getMyShowcaseEditor,
  getMySupportTickets,
  getNewsPost,
  getNewsPosts,
  getNotifications,
  getOutgoingFriendRequests,
  getPartyInviteCandidates,
  getPlayerAchievements,
  getPlayerBadges,
  getPowerDefinitionsForMenu,
  getProfileComments,
  getPromotedStoreItems,
  getPublicProfile,
  getPublicProfileSummary,
  getRequirementCatalog,
  getRequirementCatalogAdmin,
  getSessionUser,
  getShopBundles,
  getShopPowerups,
  getSiteSettings,
  getStatsSummary,
  getStoreItems,
  getThreadWith,
  getUserBrief,
  getUserFlair,
  listHordeSkins,
  searchPlayers,
};

export type Readers = typeof readers;
