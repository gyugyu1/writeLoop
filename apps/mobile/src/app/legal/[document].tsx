import { router, useLocalSearchParams } from "expo-router";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Panel from "@/components/loop-card/panel";
import TopPillBar from "@/components/loop-card/top-pill-bar";
import { getLegalDocument } from "@/lib/legal-documents";
import { colors, radius, space, type } from "@/theme/loop-card";
import { fontFamilyFor } from "@/theme/fonts";

// 약관·개인정보 처리방침 같은 안내 문서. 길게 읽는 화면이라 판 하나에 조항을 구분선으로 잇는다(카드를 쌓지 않는다).
export default function LegalDocumentScreen() {
  const params = useLocalSearchParams<{ document?: string | string[] }>();
  const document = getLegalDocument(params.document);
  const insets = useSafeAreaInsets();

  return (
    <View style={styles.safeArea}>
      <TopPillBar title="안내 문서" leading="back" onPressLeading={() => router.back()} />
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: Math.max(insets.bottom, space.lg) + space.xl }]}
        showsVerticalScrollIndicator={false}
      >
        {document ? (
          <>
            <View style={styles.heroSection}>
              <Text style={styles.pageTitle} accessibilityRole="header">
                {document.title}
              </Text>
              <Text style={styles.subtitle}>{document.subtitle}</Text>
              {document.effectiveDate ? <Text style={styles.effectiveDate}>시행일 {document.effectiveDate}</Text> : null}
            </View>

            <Panel tone="flat" style={styles.panel}>
              {document.sections.map((section, index) => (
                <View key={section.title} style={[styles.sectionCard, index > 0 && styles.sectionDivider]}>
                  <Text style={styles.sectionTitle} accessibilityRole="header">
                    {section.title}
                  </Text>

                  {section.paragraphs?.map((paragraph) => (
                    <Text key={paragraph} style={section.fine ? styles.fineParagraph : styles.paragraph}>
                      {paragraph}
                    </Text>
                  ))}

                  {section.bullets?.map((bullet) => (
                    <View key={bullet} style={styles.bulletRow}>
                      <View style={styles.bulletDot} />
                      <Text style={styles.bulletText}>{bullet}</Text>
                    </View>
                  ))}
                </View>
              ))}
            </Panel>
          </>
        ) : (
          <Panel>
            <Text style={styles.emptyTitle}>문서를 찾지 못했어요</Text>
            <Text style={styles.emptyBody}>요청한 안내 문서가 없어요. 다시 열어 주세요.</Text>
          </Panel>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.ground },
  content: {
    paddingHorizontal: space.lg,
    paddingTop: space.md,
    gap: space.lg
  },
  heroSection: { gap: space.xs + 2, paddingHorizontal: space.xs },
  pageTitle: { ...type.mission, color: colors.ink },
  subtitle: { ...type.body, fontSize: 15, lineHeight: 22, color: colors.inkSoft },
  effectiveDate: { ...type.caption, color: colors.inkMute, fontFamily: fontFamilyFor("700") },
  panel: { paddingVertical: space.xs, gap: 0 },
  sectionCard: { paddingVertical: space.lg, gap: space.sm + 2 },
  sectionDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.stampEmpty },
  sectionTitle: { ...type.title, fontSize: 17, lineHeight: 24, color: colors.ink },
  paragraph: { ...type.body, fontSize: 15, lineHeight: 24, color: colors.inkSoft },
  fineParagraph: { ...type.caption, lineHeight: 19, color: colors.inkSoft },
  bulletRow: { flexDirection: "row", alignItems: "flex-start", gap: space.sm + 2 },
  bulletDot: {
    width: 6,
    height: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.inkSoft,
    marginTop: 9
  },
  bulletText: { flex: 1, ...type.body, fontSize: 15, lineHeight: 24, color: colors.inkSoft },
  emptyTitle: { ...type.title, fontSize: 17, color: colors.ink },
  emptyBody: { ...type.body, fontSize: 15, lineHeight: 22, color: colors.inkSoft }
});
