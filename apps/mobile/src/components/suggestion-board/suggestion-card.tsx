import { SymbolView } from "expo-symbols";
import { memo } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { SUGGESTION_STATUS_LABEL, suggestionDateLabel } from "@/lib/suggestion-board";
import type { SuggestionPost, SuggestionStatus } from "@/lib/types";
import { fontFamilyFor } from "@/theme/fonts";
import { colors, lineWidth, minTouch, radius, space, type } from "@/theme/loop-card";

type Props = {
  post: SuggestionPost;
  onToggleUpvote: (post: SuggestionPost) => void;
  onOpenMenu: (post: SuggestionPost) => void;
};

const UP_ICON = { ios: "hand.thumbsup", android: "thumb_up", web: "thumb_up" } as const;
const UP_ICON_ON = { ios: "hand.thumbsup.fill", android: "thumb_up", web: "thumb_up" } as const;

/** 완료는 초록 선, 보류는 흐린 글, 나머지는 기본. 상태 이름이 글로 늘 보여 색만으로 구별하지 않는다 */
function statusChipStyle(status: SuggestionStatus) {
  if (status === "DONE") return styles.statusDone;
  return styles.statusChip;
}

/** 건의 글 한 장. 추천 버튼 하나만 있고(비추천은 없다), 오른쪽 위 '···'가 글 메뉴를 연다 */
function SuggestionCard({ post, onToggleUpvote, onOpenMenu }: Props) {
  const date = suggestionDateLabel(post.createdAt);
  const replyDate = post.adminRepliedAt ? suggestionDateLabel(post.adminRepliedAt) : "";
  return (
    <View style={styles.card} testID={`suggestion-card-${post.id}`}>
      <View style={styles.topRow}>
        <View style={styles.badges}>
          <View style={[styles.chipBase, statusChipStyle(post.status)]}>
            <Text style={post.status === "DONE" ? styles.statusDoneText : post.status === "DECLINED" ? styles.statusDeclinedText : styles.statusText}>{SUGGESTION_STATUS_LABEL[post.status]}</Text>
          </View>
          {post.isBest ? (
            <View style={[styles.chipBase, styles.bestChip]}>
              <Text style={styles.bestText}>베스트</Text>
            </View>
          ) : null}
          {post.isMine ? (
            <View style={[styles.chipBase, styles.statusChip]}>
              <Text style={styles.statusText}>내 글</Text>
            </View>
          ) : null}
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="글 메뉴"
          accessibilityHint="신고, 숨기기, 차단, 삭제를 고를 수 있어요"
          onPress={() => { onOpenMenu(post); }}
          hitSlop={4}
          style={({ pressed }) => [styles.menuButton, pressed && styles.pressed]}
        >
          <Text style={styles.menuDots}>···</Text>
        </Pressable>
      </View>

      <Text style={styles.title} accessibilityRole="header">{post.title}</Text>
      <Text style={styles.content}>{post.content}</Text>
      <Text style={styles.meta}>{post.authorDisplayName}{date ? ` · ${date}` : ""}</Text>

      {post.adminReply ? (
        <View style={styles.reply} testID={`suggestion-reply-${post.id}`}>
          <Text style={styles.replyLabel}>개발자 공식 답변{replyDate ? ` · ${replyDate}` : ""}</Text>
          <Text style={styles.replyText}>{post.adminReply}</Text>
        </View>
      ) : null}

      <View style={styles.footer}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`추천 ${post.upvoteCount}`}
          accessibilityHint={post.isMine ? "내 글에는 추천할 수 없어요" : post.upvotedByMe ? "누르면 추천을 취소해요" : "이 건의가 좋다고 알려요"}
          accessibilityState={{ selected: post.upvotedByMe }}
          onPress={() => { onToggleUpvote(post); }}
          style={({ pressed }) => [styles.upvote, post.upvotedByMe && styles.upvoteOn, post.isMine && styles.upvoteMine, pressed && styles.pressed]}
        >
          <SymbolView name={post.upvotedByMe ? UP_ICON_ON : UP_ICON} size={18} weight="bold" tintColor={post.upvotedByMe ? colors.panel : colors.ink} />
          <Text style={[styles.upvoteText, post.upvotedByMe && styles.upvoteTextOn]}>추천 {post.upvoteCount}</Text>
        </Pressable>
        {post.reportedByMe ? <Text style={styles.reported}>신고한 글이에요</Text> : null}
      </View>
    </View>
  );
}

export default memo(SuggestionCard);

const styles = StyleSheet.create({
  // 판 안의 묶음은 테두리 없는 가라앉은 면이다(DESIGN.md: 판 안에 판을 넣지 않는다)
  card: { backgroundColor: colors.sunken, borderRadius: radius.field, paddingVertical: space.md, paddingHorizontal: space.lg, gap: space.sm },
  topRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.sm },
  badges: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: space.sm, flexShrink: 1 },
  chipBase: { borderRadius: radius.pill, paddingHorizontal: space.md, paddingVertical: space.xs, borderWidth: 1 },
  // 상태는 색만이 아니라 글로도 보인다
  statusChip: { backgroundColor: colors.panel, borderColor: colors.stampEmpty },
  statusText: { ...type.caption, fontFamily: fontFamilyFor("700"), color: colors.inkSoft },
  statusDone: { backgroundColor: colors.panel, borderColor: colors.added },
  statusDoneText: { ...type.caption, fontFamily: fontFamilyFor("700"), color: colors.added },
  statusDeclined: { backgroundColor: colors.panel, borderColor: colors.stampEmpty },
  statusDeclinedText: { ...type.caption, fontFamily: fontFamilyFor("700"), color: colors.inkMute },
  bestChip: { backgroundColor: colors.highlight, borderColor: colors.line },
  bestText: { ...type.caption, fontFamily: fontFamilyFor("700"), color: colors.ink },
  menuButton: { width: minTouch, height: minTouch, marginRight: -space.sm, marginTop: -space.sm, alignItems: "center", justifyContent: "center" },
  menuDots: { ...type.guide, color: colors.ink, letterSpacing: 1 },
  title: { ...type.title, color: colors.ink },
  content: { fontSize: 15, lineHeight: 22, fontFamily: fontFamilyFor("500"), color: colors.ink },
  meta: { ...type.caption, color: colors.inkSoft },
  reply: { backgroundColor: colors.paper, borderRadius: radius.field, padding: space.md, gap: space.xs },
  replyLabel: { ...type.label, fontFamily: fontFamilyFor("700"), color: colors.added },
  replyText: { fontSize: 15, lineHeight: 22, fontFamily: fontFamilyFor("500"), color: colors.ink },
  footer: { flexDirection: "row", alignItems: "center", gap: space.md, flexWrap: "wrap" },
  upvote: {
    minHeight: minTouch,
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm,
    paddingHorizontal: space.lg,
    borderRadius: radius.pill,
    borderWidth: lineWidth,
    borderColor: colors.line,
    backgroundColor: colors.panel
  },
  upvoteOn: { backgroundColor: colors.ink },
  upvoteMine: { borderColor: colors.stampEmpty },
  upvoteText: { ...type.button, color: colors.ink },
  upvoteTextOn: { color: colors.panel },
  reported: { ...type.caption, color: colors.inkMute },
  pressed: { transform: [{ scale: 0.97 }] }
});
