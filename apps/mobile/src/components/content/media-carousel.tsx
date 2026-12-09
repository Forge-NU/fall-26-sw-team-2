import { Image } from "expo-image";
import { useRef, useState } from "react";
import { FlatList, StyleSheet, View } from "react-native";
import type { MediaResponse } from "shared-types";
import { AppText } from "@/components/ui/app-text";
import { IconButton } from "@/components/ui/icon-button";
import { ContentTokens } from "@/constants/content-tokens";
import { EmptyState } from "@/components/ui/empty-state";
import { Palette, Radii, Spacing } from "@/constants/theme";
import { imageSource } from '@/lib/image-source';

export type Photo = Omit<MediaResponse, "mediaType"> & { mediaType: "image" };

type CarouselProps = {
  items: readonly Photo[];
  /** A fixed photo height (the trip page's 300), instead of one from the width */
  height?: number;
  /**
   * card: square photos with the large radius and no badge or arrows; the
   * post card shows the page with its own dots (Figma "Post card")
   */
  variant?: "default" | "card";
  /** The photo now showing, for dots drawn outside the carousel */
  onIndexChange?: (index: number) => void;
};

export function MediaCarousel(props: CarouselProps) {
  // Reset the page on data changes; a width change remounts only the pager.
  return (
    <Carousel key={props.items.map((item) => item.id).join(":")} {...props} />
  );
}
function Carousel({ items, height, variant = "default", onIndexChange }: CarouselProps) {
  const card = variant === "card";
  const [width, setWidth] = useState(0);
  const [index, setIndexState] = useState(0);
  const setIndex = (next: number) => {
    if (next === index) return;
    setIndexState(next);
    onIndexChange?.(next);
  };
  const list = useRef<FlatList<Photo>>(null);
  const move = (next: number) => {
    setIndex(next);
    list.current?.scrollToOffset({ offset: next * width, animated: true });
  };
  return (
    <View
      style={[styles.container, card && styles.cardContainer]}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
    >
      {items.length === 0 ? (
        <EmptyState title="No photos yet" />
      ) : (
        width > 0 && (
          <>
            <FlatList
              key={width}
              ref={list}
              data={items}
              horizontal
              pagingEnabled
              initialScrollIndex={index}
              scrollEnabled={items.length > 1}
              showsHorizontalScrollIndicator={false}
              initialNumToRender={1}
              maxToRenderPerBatch={3}
              windowSize={3}
              keyExtractor={(item) => item.id}
              getItemLayout={(_, i) => ({
                length: width,
                offset: width * i,
                index: i,
              })}
              onScroll={(event) =>
                setIndex(
                  Math.max(
                    0,
                    Math.min(
                      items.length - 1,
                      Math.round(event.nativeEvent.contentOffset.x / width),
                    ),
                  ),
                )
              }
              scrollEventThrottle={16}
              renderItem={({ item, index: i }) => (
                <PhotoFrame
                  key={item.url}
                  photo={item}
                  width={width}
                  height={height}
                  square={card}
                  label={`Photo ${i + 1} of ${items.length}`}
                />
              )}
            />
            {items.length > 1 && !card && (
              <>
                <View style={styles.pageBadge} pointerEvents="none">
                  <AppText
                    variant="caption"
                    color="white"
                    accessibilityLiveRegion="polite"
                    accessibilityLabel={`Photo ${index + 1} of ${items.length}`}
                  >
                    {index + 1}/{items.length}
                  </AppText>
                </View>
                <View style={styles.controls} pointerEvents="box-none">
                  {index > 0 ? (
                    <IconButton
                      icon="chevron-left"
                      color="black"
                      variant="surface"
                      accessibilityLabel="Previous photo"
                      onPress={() => move(index - 1)}
                    />
                  ) : (
                    <View style={styles.controlSpace} />
                  )}
                  {index < items.length - 1 ? (
                    <IconButton
                      icon="chevron-right"
                      color="black"
                      variant="surface"
                      accessibilityLabel="Next photo"
                      onPress={() => move(index + 1)}
                    />
                  ) : (
                    <View style={styles.controlSpace} />
                  )}
                </View>
              </>
            )}
          </>
        )
      )}
    </View>
  );
}
function PhotoFrame({
  photo,
  width,
  height,
  square,
  label,
}: {
  photo: Photo;
  width: number;
  height?: number;
  square: boolean;
  label: string;
}) {
  const [failed, setFailed] = useState(false);
  return (
    <View
      style={[
        styles.photo,
        square && styles.squarePhoto,
        {
          width,
          height:
            height ??
            (square
              ? width
              : Math.min(
                  width / ContentTokens.photoAspectRatio,
                  ContentTokens.maxPhotoHeight,
                )),
        },
      ]}
    >
      {failed || !photo.url ? (
        <AppText variant="caption">Photo unavailable</AppText>
      ) : (
        <Image
          source={imageSource(photo.url)}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          accessibilityLabel={label}
          onError={() => setFailed(true)}
        />
      )}
    </View>
  );
}
const styles = StyleSheet.create({
  container: { width: "100%", gap: Spacing.two, overflow: "hidden" },
  photo: {
    borderRadius: Radii.medium,
    backgroundColor: Palette.peach,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
  },
  // The card clips the strip instead, so a swipe doesn't show two rounded photos
  cardContainer: { borderRadius: Radii.lg },
  squarePhoto: { borderRadius: 0 },
  controls: {
    position: "absolute",
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: Spacing.two,
  },
  pageBadge: {
    position: "absolute",
    top: Spacing.two,
    right: Spacing.two,
    backgroundColor: Palette.black,
    borderRadius: Radii.pill,
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.one,
  },
  controlSpace: {
    width: ContentTokens.actionSize,
    height: ContentTokens.actionSize,
  },
});
