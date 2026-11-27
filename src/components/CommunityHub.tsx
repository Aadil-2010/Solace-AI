import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  Heart,
  MessageCircle,
  Plus,
  Send,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { formatFirestoreTime, useSolace } from '../store/solaceStore';
import type {
  DirectMessage,
  GroupMessage,
  PostComment,
  PostTopic,
  PublicProfile,
} from '../types/solace';

type CommunityView = 'feed' | 'groups' | 'chats';

export function CommunityHub() {
  const {
    authUser,
    myProfile,
    allProfiles,
    posts,
    likedPostIds,
    groups,
    joinedGroupIds,
    directChats,
    createPost,
    togglePostLike,
    addPostComment,
    subscribePostComments,
    createGroup,
    toggleGroupMembership,
    subscribeGroupMessages,
    sendGroupMessage,
    openOrCreateDirectChat,
    subscribeDirectMessages,
    sendDirectMessage,
  } = useSolace();

  const [view, setView] = useState<CommunityView>('feed');

  // Feed State
  const [postTopic, setPostTopic] = useState<PostTopic>('Reflection');
  const [postText, setPostText] = useState('');
  const [posting, setPosting] = useState(false);
  const [expandedPostId, setExpandedPostId] = useState<string | null>(null);
  const [postComments, setPostComments] = useState<PostComment[]>([]);
  const [commentInput, setCommentInput] = useState('');

  // Groups State
  const [showCreateGroup, setShowCreateGroup] = useState(false);
  const [grpName, setGrpName] = useState('');
  const [grpFocus, setGrpFocus] = useState('');
  const [grpDesc, setGrpDesc] = useState('');
  const [activeGroupId, setActiveGroupId] = useState<string | null>(null);
  const [groupMessages, setGroupMessages] = useState<GroupMessage[]>([]);
  const [groupInput, setGroupInput] = useState('');

  // Personal 1-on-1 Chat State
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [directMessages, setDirectMessages] = useState<DirectMessage[]>([]);
  const [dmInput, setDmInput] = useState('');

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
    document.documentElement.scrollTop = 0;
  }, [view, activeGroupId, activeChatId]);

  // Subscribe to comments of expanded post
  useEffect(() => {
    if (!expandedPostId) {
      setPostComments([]);
      return;
    }
    return subscribePostComments(expandedPostId, setPostComments);
  }, [expandedPostId, subscribePostComments]);

  // Subscribe to messages of active joined group
  useEffect(() => {
    if (!activeGroupId || !joinedGroupIds.includes(activeGroupId)) {
      setGroupMessages([]);
      return;
    }
    return subscribeGroupMessages(activeGroupId, setGroupMessages);
  }, [activeGroupId, joinedGroupIds, subscribeGroupMessages]);

  // Subscribe to messages of active 1-on-1 chat
  useEffect(() => {
    if (!activeChatId) {
      setDirectMessages([]);
      return;
    }
    return subscribeDirectMessages(activeChatId, setDirectMessages);
  }, [activeChatId, subscribeDirectMessages]);

  const otherUsers = allProfiles.filter((p) => p.uid !== authUser?.uid);
  const activeGroup = groups.find((g) => g.id === activeGroupId) || null;
  const activeChat = directChats.find((c) => c.id === activeChatId) || null;

  const handlePublishPost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!postText.trim() || posting) return;
    setPosting(true);
    try {
      await createPost(postTopic, postText);
      setPostText('');
    } finally {
      setPosting(false);
    }
  };

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!grpName.trim() || !grpFocus.trim() || !grpDesc.trim()) return;
    const newId = await createGroup({
      name: grpName,
      focus: grpFocus,
      description: grpDesc,
    });
    setGrpName('');
    setGrpFocus('');
    setGrpDesc('');
    setShowCreateGroup(false);
    if (newId) setActiveGroupId(newId);
  };

  const handleStartPersonalChat = async (peer: PublicProfile) => {
    const id = await openOrCreateDirectChat(peer);
    if (id) {
      setActiveChatId(id);
      setView('chats');
    }
  };

  return (
    <div className="space-y-6">
      {/* Header + Sub-tabs */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[#EA580C]">
            100% Real Human Community · Zero Fake Profiles or Bots
          </p>
          <h2 className="font-display text-2xl font-bold text-[#1F2937]">
            Wellness Community &amp; Personal Chats
          </h2>
        </div>

        <div className="inline-flex p-1 bg-white border border-[#F3F4F6] rounded-xl gap-1">
          {(
            [
              { id: 'feed', label: 'Journey Feed' },
              { id: 'groups', label: `Wellness Groups (${groups.length})` },
              { id: 'chats', label: `Personal Chats (${directChats.length})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setView(tab.id)}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                view === tab.id
                  ? 'bg-[#EA580C] text-white'
                  : 'text-gray-600 hover:text-[#1F2937]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* VIEW 1: FACEBOOK-STYLE WELLNESS JOURNEY FEED */}
      {view === 'feed' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-8 space-y-5">
            <form
              onSubmit={(e) => void handlePublishPost(e)}
              className="bg-white rounded-2xl border border-[#F3F4F6] p-5 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#1F2937]">
                  Share your real wellness journey as {myProfile?.displayName}
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {(['Milestone', 'Reflection', 'Gratitude', 'Support Needed'] as const).map(
                    (t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => setPostTopic(t)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border cursor-pointer ${
                          postTopic === t
                            ? 'bg-amber-50 border-[#F59E0B] text-[#EA580C]'
                            : 'bg-[#FFFDF9] border-[#F3F4F6] text-gray-600'
                        }`}
                      >
                        {t}
                      </button>
                    )
                  )}
                </div>
              </div>

              <textarea
                rows={3}
                value={postText}
                onChange={(e) => setPostText(e.target.value)}
                placeholder="Share an honest update, a win, or ask peers for support..."
                className="w-full rounded-xl bg-[#FFFDF9] border border-[#E5E7EB] p-3.5 text-sm text-[#1F2937] focus:outline-none focus:border-[#EA580C]"
              />

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={posting || !postText.trim()}
                  className="min-h-[42px] px-5 py-2 rounded-xl bg-[#EA580C] hover:bg-[#C2410C] disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{posting ? 'Sharing...' : 'Share Post'}</span>
                </button>
              </div>
            </form>

            {posts.length === 0 ? (
              <div className="bg-white rounded-2xl border border-[#F3F4F6] p-8 text-center space-y-2">
                <p className="text-sm font-semibold text-[#1F2937]">
                  No wellness journeys posted yet
                </p>
                <p className="text-xs text-gray-500">
                  Real posts from signed-in users will appear here live. Share the first reflection
                  above.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {posts.map((post) => {
                  const liked = likedPostIds.includes(post.id);
                  const isExpanded = expandedPostId === post.id;
                  const authorProfile = allProfiles.find((p) => p.uid === post.authorId);

                  return (
                    <motion.article
                      key={post.id}
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="bg-white rounded-2xl border border-[#F3F4F6] p-5 space-y-3"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-9 h-9 rounded-full bg-amber-100 text-[#EA580C] font-display font-bold text-sm flex items-center justify-center shrink-0">
                            {post.authorName.slice(0, 1).toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-[#1F2937] truncate">
                              {post.authorName}{' '}
                              <span className="font-normal text-xs text-gray-500">
                                @{post.authorHandle}
                              </span>
                            </p>
                            <p className="text-xs text-gray-400">
                              {post.topic} · {formatFirestoreTime(post.createdAt)}
                            </p>
                          </div>
                        </div>

                        {post.authorId !== authUser?.uid && authorProfile && (
                          <button
                            type="button"
                            onClick={() => void handleStartPersonalChat(authorProfile)}
                            className="min-h-[36px] px-3 py-1 rounded-xl bg-[#FFFDF9] border border-[#E5E7EB] hover:border-[#EA580C] text-xs font-medium text-[#1F2937] inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                          >
                            <MessageCircle className="w-3.5 h-3.5 text-[#EA580C]" />
                            <span>Message</span>
                          </button>
                        )}
                      </div>

                      <p className="text-sm text-gray-700 leading-relaxed whitespace-pre-wrap">
                        {post.content}
                      </p>

                      <div className="pt-2 border-t border-[#F3F4F6] flex items-center gap-4">
                        <button
                          type="button"
                          onClick={() => void togglePostLike(post.id)}
                          className={`min-h-[36px] px-3 py-1 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                            liked
                              ? 'bg-amber-50 text-[#EA580C]'
                              : 'text-gray-600 hover:bg-[#FFFDF9]'
                          }`}
                        >
                          <Heart className={`w-4 h-4 ${liked ? 'fill-[#EA580C]' : ''}`} />
                          <span className="font-mono-tabular">{post.likesCount}</span>
                          <span>Support</span>
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            setExpandedPostId(isExpanded ? null : post.id)
                          }
                          className="min-h-[36px] px-3 py-1 rounded-lg text-xs font-medium text-gray-600 hover:bg-[#FFFDF9] inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <MessageCircle className="w-4 h-4" />
                          <span className="font-mono-tabular">{post.commentsCount}</span>
                          <span>Comments</span>
                        </button>
                      </div>

                      {isExpanded && (
                        <div className="pt-3 border-t border-[#F3F4F6] space-y-3">
                          <div className="space-y-2 max-h-52 overflow-y-auto">
                            {postComments.length === 0 ? (
                              <p className="text-xs text-gray-400">
                                No comments yet. Leave an encouraging note.
                              </p>
                            ) : (
                              postComments.map((c) => (
                                <div
                                  key={c.id}
                                  className="rounded-xl bg-[#FFFDF9] border border-[#F3F4F6] p-3 text-xs space-y-1"
                                >
                                  <div className="flex items-center justify-between text-gray-500">
                                    <span className="font-semibold text-[#1F2937]">
                                      {c.authorName}
                                    </span>
                                    <span>{formatFirestoreTime(c.createdAt)}</span>
                                  </div>
                                  <p className="text-gray-700">{c.content}</p>
                                </div>
                              ))
                            )}
                          </div>

                          <form
                            onSubmit={async (e) => {
                              e.preventDefault();
                              if (!commentInput.trim()) return;
                              await addPostComment(post.id, commentInput);
                              setCommentInput('');
                            }}
                            className="flex items-center gap-2"
                          >
                            <input
                              type="text"
                              value={commentInput}
                              onChange={(e) => setCommentInput(e.target.value)}
                              placeholder="Write a supportive comment..."
                              className="flex-1 min-h-[38px] px-3 rounded-xl bg-[#FFFDF9] border border-[#E5E7EB] text-xs focus:outline-none focus:border-[#EA580C]"
                            />
                            <button
                              type="submit"
                              disabled={!commentInput.trim()}
                              className="min-h-[38px] px-3.5 rounded-xl bg-[#EA580C] text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
                            >
                              Reply
                            </button>
                          </form>
                        </div>
                      )}
                    </motion.article>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right Sidebar: Real Community Directory */}
          <aside className="lg:col-span-4 bg-white rounded-2xl border border-[#F3F4F6] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-sm font-semibold text-[#1F2937]">
                Real Community Members
              </h3>
              <span className="text-xs font-mono-tabular text-gray-400">
                {otherUsers.length}
              </span>
            </div>

            {otherUsers.length === 0 ? (
              <p className="text-xs text-gray-500 leading-relaxed">
                No other users have signed in yet. Invite a friend or sign in from a second
                account to start real 1-on-1 personal chats.
              </p>
            ) : (
              <div className="space-y-2.5">
                {otherUsers.map((peer) => (
                  <div
                    key={peer.uid}
                    className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-[#FFFDF9] border border-[#F3F4F6]"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#1F2937] truncate">
                        {peer.displayName}
                      </p>
                      <p className="text-[11px] text-gray-500 truncate">
                        @{peer.handle} · {peer.role}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleStartPersonalChat(peer)}
                      className="min-h-[34px] px-3 rounded-lg bg-white border border-[#E5E7EB] hover:border-[#EA580C] text-xs font-semibold text-[#EA580C] cursor-pointer shrink-0"
                    >
                      Chat
                    </button>
                  </div>
                ))}
              </div>
            )}
          </aside>
        </div>
      )}

      {/* VIEW 2: USER-CREATED WELLNESS GROUPS */}
      {view === 'groups' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-gray-600">
              Create your own peer wellness group or join one started by another real user.
            </p>
            <button
              type="button"
              onClick={() => setShowCreateGroup((s) => !s)}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-[#EA580C] hover:bg-[#C2410C] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              {showCreateGroup ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
              <span>{showCreateGroup ? 'Cancel' : 'Create Wellness Group'}</span>
            </button>
          </div>

          {showCreateGroup && (
            <form
              onSubmit={(e) => void handleCreateGroup(e)}
              className="bg-white rounded-2xl border border-[#F59E0B] p-5 space-y-3"
            >
              <h3 className="font-display text-base font-semibold text-[#1F2937]">
                Start a New Wellness Group
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  required
                  value={grpName}
                  onChange={(e) => setGrpName(e.target.value)}
                  placeholder="Group Name (e.g. Morning Walkers)"
                  className="h-11 px-3.5 rounded-xl bg-[#FFFDF9] border border-[#E5E7EB] text-sm focus:outline-none focus:border-[#EA580C]"
                />
                <input
                  type="text"
                  required
                  value={grpFocus}
                  onChange={(e) => setGrpFocus(e.target.value)}
                  placeholder="Focus (e.g. Alcohol-Free Weekends)"
                  className="h-11 px-3.5 rounded-xl bg-[#FFFDF9] border border-[#E5E7EB] text-sm focus:outline-none focus:border-[#EA580C]"
                />
              </div>
              <textarea
                rows={2}
                required
                value={grpDesc}
                onChange={(e) => setGrpDesc(e.target.value)}
                placeholder="What is this group about and how do members support one another?"
                className="w-full rounded-xl bg-[#FFFDF9] border border-[#E5E7EB] p-3 text-sm focus:outline-none focus:border-[#EA580C]"
              />
              <button
                type="submit"
                className="min-h-[42px] px-5 py-2 rounded-xl bg-[#EA580C] text-white text-xs font-semibold cursor-pointer"
              >
                Create Group
              </button>
            </form>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-5 space-y-3">
              {groups.length === 0 ? (
                <div className="bg-white rounded-2xl border border-[#F3F4F6] p-6 text-center space-y-2">
                  <Users className="w-7 h-7 text-[#F59E0B] mx-auto" />
                  <p className="text-sm font-semibold text-[#1F2937]">No wellness groups yet</p>
                  <p className="text-xs text-gray-500">
                    Create the first peer support group above so real members can connect.
                  </p>
                </div>
              ) : (
                groups.map((grp) => {
                  const joined = joinedGroupIds.includes(grp.id);
                  const selected = activeGroupId === grp.id;
                  return (
                    <div
                      key={grp.id}
                      onClick={() => setActiveGroupId(grp.id)}
                      className={`bg-white rounded-2xl border p-5 space-y-3 transition-colors cursor-pointer ${
                        selected ? 'border-[#EA580C]' : 'border-[#F3F4F6] hover:border-[#F59E0B]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-xs text-[#EA580C] font-medium">{grp.focus}</p>
                          <h4 className="font-display text-base font-semibold text-[#1F2937]">
                            {grp.name}
                          </h4>
                        </div>
                        <span className="text-xs font-mono-tabular text-gray-500">
                          {grp.memberCount} member{grp.memberCount === 1 ? '' : 's'}
                        </span>
                      </div>
                      <p className="text-xs text-gray-600 leading-relaxed">{grp.description}</p>
                      <div className="flex items-center justify-between pt-2 border-t border-[#F3F4F6]">
                        <span className="text-[11px] text-gray-400">
                          Created by {grp.creatorName}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void toggleGroupMembership(grp.id);
                            if (!joined) setActiveGroupId(grp.id);
                          }}
                          className={`min-h-[36px] px-3.5 py-1 rounded-xl text-xs font-semibold cursor-pointer ${
                            joined
                              ? 'bg-amber-50 border border-[#F59E0B] text-amber-900'
                              : 'bg-[#EA580C] text-white'
                          }`}
                        >
                          {joined ? 'Joined' : 'Join Group'}
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Active Group Discussion Thread */}
            <div className="lg:col-span-7 bg-white rounded-2xl border border-[#F3F4F6] flex flex-col h-[500px] overflow-hidden">
              {!activeGroup ? (
                <div className="h-full flex flex-col items-center justify-center p-6 text-center space-y-2">
                  <Users className="w-8 h-8 text-gray-300" />
                  <p className="text-sm font-medium text-gray-600">
                    Select or create a wellness group to open its real-time chat
                  </p>
                </div>
              ) : !joinedGroupIds.includes(activeGroup.id) ? (
                <div className="h-full flex flex-col items-center justify-center p-6 text-center space-y-3">
                  <h4 className="font-display text-base font-semibold text-[#1F2937]">
                    {activeGroup.name}
                  </h4>
                  <p className="text-xs text-gray-500 max-w-sm">
                    Join this group to read and participate in peer discussions.
                  </p>
                  <button
                    type="button"
                    onClick={() => void toggleGroupMembership(activeGroup.id)}
                    className="min-h-[42px] px-5 py-2 rounded-xl bg-[#EA580C] text-white text-xs font-semibold cursor-pointer"
                  >
                    Join {activeGroup.name}
                  </button>
                </div>
              ) : (
                <>
                  <div className="px-5 py-4 border-b border-[#F3F4F6] bg-[#FFFDF9] flex items-center justify-between">
                    <div>
                      <h4 className="font-display text-sm font-semibold text-[#1F2937]">
                        {activeGroup.name}
                      </h4>
                      <p className="text-xs text-gray-500">
                        {activeGroup.focus} · {activeGroup.memberCount} members
                      </p>
                    </div>
                  </div>

                  <div className="flex-1 overflow-y-auto p-5 space-y-3">
                    {groupMessages.length === 0 ? (
                      <p className="text-xs text-gray-400 text-center py-8">
                        No messages in this group yet. Say hello to start the conversation.
                      </p>
                    ) : (
                      groupMessages.map((m) => (
                        <div
                          key={m.id}
                          className={`rounded-xl p-3 text-xs space-y-1 max-w-[85%] ${
                            m.senderId === authUser?.uid
                              ? 'bg-amber-50 border border-amber-100 ml-auto'
                              : 'bg-[#FFFDF9] border border-[#F3F4F6]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-3 text-[11px] text-gray-500">
                            <span className="font-semibold text-[#1F2937]">
                              {m.senderName} (@{m.senderHandle})
                            </span>
                            <span>{formatFirestoreTime(m.createdAt)}</span>
                          </div>
                          <p className="text-gray-700 leading-relaxed">{m.text}</p>
                        </div>
                      ))
                    )}
                  </div>

                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (!groupInput.trim()) return;
                      await sendGroupMessage(activeGroup.id, groupInput);
                      setGroupInput('');
                    }}
                    className="p-4 border-t border-[#F3F4F6] flex items-center gap-2"
                  >
                    <input
                      type="text"
                      value={groupInput}
                      onChange={(e) => setGroupInput(e.target.value)}
                      placeholder="Write a message to the group..."
                      className="flex-1 min-h-[42px] px-3.5 rounded-xl bg-[#FFFDF9] border border-[#E5E7EB] text-xs focus:outline-none focus:border-[#EA580C]"
                    />
                    <button
                      type="submit"
                      disabled={!groupInput.trim()}
                      className="min-h-[42px] px-4 rounded-xl bg-[#EA580C] text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
                    >
                      Send
                    </button>
                  </form>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* VIEW 3: 1-ON-1 PERSONAL CHATS */}
      {view === 'chats' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Active Threads + Start New DM */}
          <div className="lg:col-span-4 space-y-4">
            <div className="bg-white rounded-2xl border border-[#F3F4F6] p-4 space-y-3">
              <h3 className="font-display text-sm font-semibold text-[#1F2937]">
                Your Personal Chats
              </h3>
              {directChats.length === 0 ? (
                <p className="text-xs text-gray-500">
                  No 1-on-1 conversations yet. Select any real user below to message them.
                </p>
              ) : (
                <div className="space-y-2">
                  {directChats.map((chat) => {
                    const otherName =
                      chat.participantA === authUser?.uid
                        ? chat.participantBName
                        : chat.participantAName;
                    return (
                      <button
                        key={chat.id}
                        type="button"
                        onClick={() => setActiveChatId(chat.id)}
                        className={`w-full p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                          activeChatId === chat.id
                            ? 'bg-amber-50 border-[#F59E0B]'
                            : 'bg-[#FFFDF9] border-[#F3F4F6] hover:border-[#F59E0B]'
                        }`}
                      >
                        <p className="text-xs font-semibold text-[#1F2937]">{otherName}</p>
                        <p className="text-[11px] text-gray-500 truncate mt-0.5">
                          {chat.lastMessage || 'New conversation'}
                        </p>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="bg-white rounded-2xl border border-[#F3F4F6] p-4 space-y-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#1F2937]">
                <UserPlus className="w-4 h-4 text-[#EA580C]" />
                <span>Start Chat With Community User</span>
              </div>
              {otherUsers.length === 0 ? (
                <p className="text-xs text-gray-400">
                  Other signed-in users will appear here automatically.
                </p>
              ) : (
                <div className="space-y-2">
                  {otherUsers.map((peer) => (
                    <button
                      key={peer.uid}
                      type="button"
                      onClick={() => void handleStartPersonalChat(peer)}
                      className="w-full p-2.5 rounded-xl bg-[#FFFDF9] border border-[#F3F4F6] hover:border-[#EA580C] flex items-center justify-between text-xs cursor-pointer"
                    >
                      <span className="font-medium text-[#1F2937] truncate">
                        {peer.displayName} (@{peer.handle})
                      </span>
                      <span className="text-[#EA580C] font-semibold">Open</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Right: Active 1-on-1 Chat Thread */}
          <div className="lg:col-span-8 bg-white rounded-2xl border border-[#F3F4F6] flex flex-col h-[520px] overflow-hidden">
            {!activeChat ? (
              <div className="h-full flex flex-col items-center justify-center p-6 text-center space-y-2">
                <MessageCircle className="w-8 h-8 text-gray-300" />
                <p className="text-sm font-medium text-gray-600">
                  Select a personal chat to send real-time messages
                </p>
              </div>
            ) : (
              <>
                <div className="px-5 py-4 border-b border-[#F3F4F6] bg-[#FFFDF9]">
                  <h4 className="font-display text-sm font-semibold text-[#1F2937]">
                    {activeChat.participantA === authUser?.uid
                      ? activeChat.participantBName
                      : activeChat.participantAName}
                  </h4>
                  <p className="text-xs text-gray-500">Private 1-on-1 encrypted Firestore thread</p>
                </div>

                <div className="flex-1 overflow-y-auto p-5 space-y-3">
                  {directMessages.length === 0 ? (
                    <p className="text-xs text-gray-400 text-center py-8">
                      Send the first message below.
                    </p>
                  ) : (
                    directMessages.map((m) => (
                      <div
                        key={m.id}
                        className={`rounded-xl p-3 text-xs space-y-1 max-w-[82%] ${
                          m.senderId === authUser?.uid
                            ? 'bg-[#EA580C] text-white ml-auto'
                            : 'bg-[#FFFDF9] border border-[#F3F4F6] text-[#1F2937]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-3 text-[11px] opacity-80">
                          <span className="font-semibold">{m.senderName}</span>
                          <span>{formatFirestoreTime(m.createdAt)}</span>
                        </div>
                        <p className="leading-relaxed">{m.text}</p>
                      </div>
                    ))
                  )}
                </div>

                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!dmInput.trim()) return;
                    await sendDirectMessage(activeChat.id, dmInput);
                    setDmInput('');
                  }}
                  className="p-4 border-t border-[#F3F4F6] flex items-center gap-2"
                >
                  <input
                    type="text"
                    value={dmInput}
                    onChange={(e) => setDmInput(e.target.value)}
                    placeholder="Write a personal message..."
                    className="flex-1 min-h-[42px] px-3.5 rounded-xl bg-[#FFFDF9] border border-[#E5E7EB] text-xs focus:outline-none focus:border-[#EA580C]"
                  />
                  <button
                    type="submit"
                    disabled={!dmInput.trim()}
                    className="min-h-[42px] px-4 rounded-xl bg-[#EA580C] text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
                  >
                    Send
                  </button>
                </form>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
