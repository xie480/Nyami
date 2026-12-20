import LinearGradient from 'react-native-linear-gradient';
import {PrintArt} from '../components/PrintArt';
import React, {memo, useState} from 'react';
import {
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import {useIsFocused} from '@react-navigation/native';
import {Header} from '../components/Header';
import {Slider} from '../components/Slider';
import {Switch} from '../components/Switch';
import {GraphicEQ} from '../components/eq/GraphicEQ';
import {ParametricEQ} from '../components/eq/ParametricEQ';
import {PEQFilterEditor} from '../components/eq/PEQFilterEditor';
import {PresetSelector} from '../components/eq/PresetSelector';
import {SpectrumView} from '../components/eq/SpectrumView';
import {useSpectrumPoller} from '../hooks/useSpectrumPoller';
import {State, usePlaybackState} from 'react-native-track-player';
import {usePlayerStore} from '../store/playerStore';
import {BAND_FREQUENCIES, EMOTION_PRESETS, useEQStore} from '../store/eqStore';
import type {EQMode, GraphicBands} from '../store/eqStore';
import {useTheme} from '../theme';

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 8,
    paddingTop: 6,
    paddingBottom: 36,
  },
  heroCard: {
    borderRadius: 5,
    borderWidth: 1,
    padding: 20,
    overflow: 'hidden',
  },

  heroDivider: {
    height: 1,
    marginVertical: 16,
  },
  heroControl: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  heroControlCopy: {
    flex: 1,
    marginRight: 12,
  },
  heroControlTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  heroControlHint: {
    fontSize: 13,
    lineHeight: 20,
    marginTop: 4,
  },
  sectionCard: {
    marginTop: 14,
    borderRadius: 5,
    borderWidth: 1,
    padding: 16,
  },
  sectionHeadingRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 3,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  sectionSubtitle: {
    fontSize: 13,
    lineHeight: 20,
    marginTop: 3,
  },
  resetButton: {
    minHeight: 48,
    minWidth: 68,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 5,
  },
  resetText: {
    fontSize: 13,
    fontWeight: '700',
    marginLeft: 4,
  },
  spectrumHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  liveBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 99,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginRight: 5,
  },
  liveText: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  spectrumView: {
    width: '100%',
    height: 96,
    backgroundColor: '#211D1B',
    marginTop: 0,
    borderRadius: 7,
    overflow: 'hidden',
  },
  editorCard: {
    marginTop: 14,
    borderRadius: 5,
    borderWidth: 1,
    paddingTop: 16,
    paddingBottom: 16,
    overflow: 'hidden',
  },
  editorHeader: {
    paddingHorizontal: 16,
    marginBottom: 13,
  },
  control:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',minHeight:39,borderBottomWidth:.5,borderColor:'#C8BCAD'},
  modeRow: {
    flexDirection: 'row',
    marginTop: 13,
    marginHorizontal: 2,
    gap:8, padding:0,
    borderRadius: 5,
  },
  modeButton: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    minHeight: 29,
    borderRadius: 3,
  },
  modeText: {
    fontSize: 13,
    fontWeight: '700',
    marginLeft: 6,
  },
  editorBody: {
    marginTop: 12,
  },
  eqScrollArea: {
    marginHorizontal: -16,
    paddingHorizontal: 16,
  },
  bandGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    marginTop: 13,
    alignItems: 'center',
  },
  bandItem: {
    alignItems: 'center',
    width: '20%',
    paddingVertical: 8,
  },
  bandFreq: {
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 5,
  },
  bandValue: {
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 5,
  },
  miniBarTrack: {
    width: 18,
    height: 4,
    borderRadius: 2,
    justifyContent: 'center',
    overflow: 'hidden',
  },
  miniBar: {
    height: 4,
    borderRadius: 2,
  },
  peqSection: {
    marginHorizontal: 16,
  },
  peqGraph: {
    minWidth: 320,
  },
  peqFilterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 10,
  },
  peqFilterScroll: {
    flex: 1,
  },
  peqFilterChip: {
    minHeight: 60,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 5,
    borderWidth: 1,
    minWidth: 88,
    marginRight: 7,
  },
  peqFilterChipText: {
    fontSize: 13,
    fontWeight: '700',
  },
  peqFilterChipSub: {
    fontSize: 12,
    fontWeight: '500',
    marginTop: 3,
  },
  addFilterButton: {
    width: 48,
    height: 48,
    borderRadius: 5,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 4,
  },
  addFilterText: {
    fontSize: 21,
    fontWeight: '500',
    lineHeight: 24,
  },
});

const MODE_OPTIONS: Array<{key: EQMode; label: string; icon: string}> = [
  {key: 'graphic', label: '图形均衡', icon: 'equalizer'},
  {key: 'parametric', label: '参数均衡', icon: 'chart-bell-curve-cumulative'},
];

interface BandDetailProps {
  graphicBands: GraphicBands;
}

const BandDetail = memo<BandDetailProps>(({graphicBands}) => {
  const t = useTheme();

  return (
    <View style={{paddingHorizontal: 16, marginTop: 18}}>
      <View style={styles.sectionHeadingRow}>
        <Text style={[styles.sectionTitle, {color: t.colors.text}]}>
          频段概览
        </Text>
        <Text style={{fontSize: 12, color: t.colors.textHint}}>
          10 BAND · dB
        </Text>
      </View>
      <View style={styles.bandGrid}>
        {BAND_FREQUENCIES.map((freq, index) => {
          const value = graphicBands[index];
          const magnitude = Math.abs(value) / 12;
          const color = value === 0 ? t.colors.textHint : t.colors.primary;
          return (
            <View key={freq} style={styles.bandItem}>
              <Text style={[styles.bandFreq, {color: t.colors.textSub}]}>
                {freq}
              </Text>
              <Text style={[styles.bandValue, {color}]}>
                {value > 0 ? '+' : ''}
                {value}
              </Text>
              <View
                style={[
                  styles.miniBarTrack,
                  {backgroundColor: t.colors.divider},
                ]}>
                <View
                  style={[
                    styles.miniBar,
                    {
                      width: `${Math.max(12, magnitude * 100)}%`,
                      backgroundColor: color,
                    },
                  ]}
                />
              </View>
            </View>
          );
        })}
      </View>
    </View>
  );
});

export const SoundLabScreen = () => {
  const t = useTheme();
  const isFocused = useIsFocused();
  const mode = useEQStore(state => state.mode);
  const setMode = useEQStore(state => state.setMode);
  const enabled = useEQStore(state => state.enabled);
  const setEnabled = useEQStore(state => state.setEnabled);
  const loudnessEnabled = useEQStore(state => state.loudnessEnabled);
  const setLoudnessEnabled = useEQStore(state => state.setLoudnessEnabled);
  const loudnessTargetDb = useEQStore(state => state.loudnessTargetDb);
  const setLoudnessTargetDb = useEQStore(
    state => state.setLoudnessTargetDb,
  );
  const activePresetId = useEQStore(state => state.activePresetId);
  const resetToFlat = useEQStore(state => state.resetToFlat);
  const [selectedFilterId, setSelectedFilterId] = useState<number | null>(null);
  const activePreset = EMOTION_PRESETS.find(
    preset => preset.id === activePresetId,
  );
  const playback = usePlaybackState();
  const isPlaying = playback.state === State.Playing;
  const currentBvid = usePlayerStore(state => state.currentBvid);
  const {spectrum, catEarLeft, catEarRight} = useSpectrumPoller(
    isFocused && isPlaying,
    undefined,
    undefined,
    undefined,
    currentBvid,
  );

  return (
    <View style={[styles.safeArea, {backgroundColor: t.colors.background}]}>
      <StatusBar
        barStyle={t.isDark ? 'light-content' : 'dark-content'}
        translucent
        backgroundColor="transparent"
      />
      <Header title="声音实验室" showBack noBorder />

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}>
<View style={{flexDirection:'row',alignItems:'center',borderBottomWidth:0.6,borderColor:t.colors.divider,paddingBottom:6}}><View style={{flex:1}}><Text style={{fontFamily:'serif',fontSize:9,letterSpacing:2,color:t.colors.text}}>SOUND LAB</Text><Text style={{fontFamily:'serif',fontWeight:'700',fontSize:24,color:t.colors.primary,marginTop:6}}>精细调音</Text><View style={{width:22,height:3,backgroundColor:t.colors.primary,marginTop:7}}/></View><View style={{width:'60%',aspectRatio:200/74,overflow:'hidden',borderRadius:8}}><PrintArt scene='amplifier' animate={false}/><LinearGradient pointerEvents='none' colors={[t.colors.background, t.colors.background+'00']} start={{x:0,y:0}} end={{x:1,y:0}} style={{position:'absolute',left:0,top:0,bottom:0,width:'26%'}}/></View></View>
<View style={styles.control}><Text style={[styles.sectionTitle,{color:t.colors.text}]}>均衡器总开关</Text><Switch accessibilityLabel='均衡器总开关' value={enabled} onValueChange={setEnabled}/></View>
<View style={styles.control}><Text style={[styles.sectionTitle,{color:t.colors.text,marginRight:12}]}>声音预设</Text><View style={{flex:1}}><PresetSelector/></View></View>
<View style={styles.control}><Text style={[styles.sectionTitle,{color:t.colors.text}]}>实时频谱</Text><Text style={{color:enabled?'#45742C':t.colors.textHint,fontSize:10,letterSpacing:1}}>●  {enabled?'EQ ON':'EQ OFF'}</Text></View>
          <SpectrumView
            style={styles.spectrumView}
            isPlaying={isPlaying}
            spectrumData={spectrum}
            catEarLeft={catEarLeft}
            catEarRight={catEarRight}
          />
<View><View style={styles.modeRow}>{MODE_OPTIONS.map(option=><TouchableOpacity key={option.key} accessibilityRole='tab' accessibilityState={{selected:mode===option.key}} onPress={()=>setMode(option.key)} hitSlop={5} style={[styles.modeButton,{borderWidth:.6,borderColor:t.colors.textSub,backgroundColor:mode===option.key?t.colors.primary:'transparent'}]}><Text style={{fontSize:13,fontWeight:'600',color:mode===option.key?t.colors.onPrimary:t.colors.text}}>{option.label}</Text></TouchableOpacity>)}</View>
          {mode === 'graphic' ? (
            <GraphicEQSection enabled={enabled} />
          ) : (
            <PEQSection
              enabled={enabled}
              selectedFilterId={selectedFilterId}
              onSelectFilter={setSelectedFilterId}
            />
          )}
</View><View style={{marginHorizontal:6}}>
          <View style={[styles.heroControl, {marginTop: 18}]}>
            <View style={styles.heroControlCopy}>
              <Text style={[styles.heroControlTitle, {color: t.colors.text}]}>
                响度匹配
              </Text>
              <Text
                style={[styles.heroControlHint, {color: t.colors.textHint}]}>
                {loudnessEnabled
                  ? `目标 ${loudnessTargetDb.toFixed(1)} dBFS RMS，缓慢跟随`
                  : '关闭后不改变原音的整体响度'}
              </Text>
            </View>
            <Switch
              accessibilityLabel="响度匹配"
              value={loudnessEnabled}
              onValueChange={setLoudnessEnabled}
            />
          </View>
          <Slider
            accessibilityLabel="响度匹配目标"
            accessibilityValueText={`${loudnessTargetDb.toFixed(1)} dBFS RMS`}
            disabled={!loudnessEnabled}
            maximumTrackColor={t.colors.divider}
            maximumValue={-12}
            minimumTrackColor={t.colors.primary}
            minimumValue={-24}
            onValueChange={setLoudnessTargetDb}
            step={0.5}
            thumbColor={t.colors.primary}
            value={loudnessTargetDb}
          /><View style={styles.control}><Text style={{color:t.colors.textSub}}>{activePreset?.description}</Text><TouchableOpacity onPress={resetToFlat} style={{padding:10}}><Text style={{color:t.colors.primary}}>恢复原音</Text></TouchableOpacity></View></View></ScrollView>
    </View>
  );
};

interface GraphicEQSectionProps {
  enabled: boolean;
}

const GraphicEQSection = memo<GraphicEQSectionProps>(({enabled}) => {
  const graphicBands = useEQStore(state => state.graphicBands);
  return (
    <View style={styles.editorBody}>
        <View
        accessibilityElementsHidden={!enabled}
        importantForAccessibility={enabled ? 'auto' : 'no-hide-descendants'}
        pointerEvents={enabled ? 'auto' : 'none'}
        style={{opacity: enabled ? 1 : 0.45}}>
        <View style={{paddingHorizontal: 0}}>
          <GraphicEQ />
        </View>
        <BandDetail graphicBands={graphicBands} />
      </View>
    </View>
  );
});

interface PEQSectionProps {
  enabled: boolean;
  selectedFilterId: number | null;
  onSelectFilter: (id: number | null) => void;
}

const PEQSection = memo<PEQSectionProps>(
  ({enabled, selectedFilterId, onSelectFilter}) => {
    const t = useTheme();
    const peqFilters = useEQStore(state => state.peqFilters);
    const addFilter = useEQStore(state => state.addFilter);
    const selectedFilter = selectedFilterId
      ? peqFilters.find(filter => filter.id === selectedFilterId) ?? null
      : null;

    const addAndSelectFilter = () => {
      const nextId =
        peqFilters.length > 0
          ? Math.max(...peqFilters.map(filter => filter.id)) + 1
          : 1;
      addFilter();
      onSelectFilter(nextId);
    };

    return (
      <View style={styles.editorBody}>
        <View pointerEvents={enabled ? 'auto' : 'none'} accessibilityElementsHidden={!enabled} importantForAccessibility={enabled ? 'auto' : 'no-hide-descendants'} style={[styles.peqSection, {opacity: enabled ? 1 : 0.45}]}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            bounces={false}
            nestedScrollEnabled>
            <View style={styles.peqGraph}>
              <ParametricEQ
                filters={peqFilters}
                onSelectFilter={onSelectFilter}
                selectedFilterId={selectedFilterId}
              />
            </View>
          </ScrollView>

          <View style={styles.peqFilterRow}>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={styles.peqFilterScroll}>
              {peqFilters.map(filter => {
                const selected = selectedFilterId === filter.id;
                const frequency =
                  filter.frequency >= 1000
                    ? `${(filter.frequency / 1000).toFixed(1)}k`
                    : `${filter.frequency}`;
                return (
                  <TouchableOpacity
                    key={filter.id}
                    accessibilityRole="button"
                    accessibilityLabel={`滤波器 ${filter.id}，${frequency} 赫兹，增益 ${filter.gain} 分贝，${filter.enabled ? '已启用' : '已关闭'}`}
                    accessibilityState={{selected}}
                    activeOpacity={0.75}
                    onPress={() => onSelectFilter(selected ? null : filter.id)}
                    style={[
                      styles.peqFilterChip,
                      {
                        backgroundColor: selected
                          ? t.colors.primaryLight
                          : t.colors.surfaceHigh,
                        borderColor: selected
                          ? t.colors.primary
                          : t.colors.divider,
                      },
                    ]}>
                    <Text
                      style={[
                        styles.peqFilterChipText,
                        {
                          color: filter.enabled
                            ? t.colors.primary
                            : t.colors.textSub,
                        },
                      ]}>
                      滤波器 {filter.id} · {filter.enabled ? '开' : '关'}
                    </Text>
                    <Text
                      style={[
                        styles.peqFilterChipSub,
                        {color: t.colors.textHint},
                      ]}>
                      {frequency} Hz · {filter.gain > 0 ? '+' : ''}
                      {filter.gain} dB
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="添加滤波器"
              activeOpacity={0.75}
              onPress={addAndSelectFilter}
              style={[
                styles.addFilterButton,
                {
                  borderColor: t.colors.primary,
                  backgroundColor: t.colors.primaryLight,
                },
              ]}>
              <Text style={[styles.addFilterText, {color: t.colors.primary}]}>
                +
              </Text>
            </TouchableOpacity>
          </View>

          {selectedFilter && (
            <PEQFilterEditor
              filter={selectedFilter}
              onClose={() => onSelectFilter(null)}
            />
          )}
        </View>
      </View>
    );
  },
);
