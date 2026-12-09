import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';

import 'package:audioplayers/audioplayers.dart';
import 'package:http/http.dart' as http;
import 'package:material_ui/material_ui.dart';
import 'package:record/record.dart';
import 'package:url_launcher/url_launcher.dart';
import 'package:web_socket_channel/web_socket_channel.dart';

import 'ai_models.dart';

class AiChatView extends StatefulWidget {
  const AiChatView({
    super.key,
    required this.activeNote,
    required this.messages,
    required this.chatMode,
    required this.includeNoteContext,
    required this.isSending,
    required this.error,
    required this.accentColor,
    required this.cardColor,
    required this.borderColor,
    required this.primaryTextColor,
    required this.mutedTextColor,
    required this.onChangeMode,
    required this.onToggleNoteContext,
    required this.onSendMessage,
    required this.onClearChat,
    required this.onInsertIntoNote,
  });

  final NoteItem? activeNote;
  final List<ChatMessageItem> messages;
  final ChatMode chatMode;
  final bool includeNoteContext;
  final bool isSending;
  final String? error;
  final Color accentColor;
  final Color cardColor;
  final Color borderColor;
  final Color primaryTextColor;
  final Color mutedTextColor;
  final ValueChanged<ChatMode> onChangeMode;
  final ValueChanged<bool> onToggleNoteContext;
  final ValueChanged<String> onSendMessage;
  final VoidCallback onClearChat;
  final ValueChanged<String> onInsertIntoNote;

  @override
  State<AiChatView> createState() => _AiChatViewState();
}

class _AiChatViewState extends State<AiChatView> {
  final TextEditingController _composer = TextEditingController();

  @override
  void dispose() {
    _composer.dispose();
    super.dispose();
  }

  void _submit() {
    final text = _composer.text.trim();
    if (text.isEmpty || widget.isSending) return;
    _composer.clear();
    widget.onSendMessage(text);
  }

  @override
  Widget build(BuildContext context) {
    final activeTitle = widget.activeNote?.title.trim().isNotEmpty == true
        ? widget.activeNote!.title.trim()
        : 'Untitled note';

    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 16, 16, 10),
          child: Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'AI Chat',
                      style: TextStyle(
                        fontSize: 20,
                        fontWeight: FontWeight.w700,
                        color: widget.primaryTextColor,
                      ),
                    ),
                    Text(
                      'Multi-turn assistant',
                      style: TextStyle(
                        fontSize: 12,
                        color: widget.mutedTextColor,
                      ),
                    ),
                  ],
                ),
              ),
              DropdownButton<ChatMode>(
                value: widget.chatMode,
                underline: const SizedBox.shrink(),
                items: const [
                  DropdownMenuItem(
                    value: ChatMode.general,
                    child: Text('General'),
                  ),
                  DropdownMenuItem(
                    value: ChatMode.quick,
                    child: Text('Quick'),
                  ),
                  DropdownMenuItem(
                    value: ChatMode.deep,
                    child: Text('Deep Analysis'),
                  ),
                  DropdownMenuItem(
                    value: ChatMode.plan,
                    child: Text('Complex Plan'),
                  ),
                ],
                onChanged: (val) {
                  if (val != null) widget.onChangeMode(val);
                },
              ),
              if (widget.messages.isNotEmpty)
                IconButton(
                  icon: const Icon(Icons.delete_outline, size: 20),
                  tooltip: 'Clear chat',
                  onPressed: widget.onClearChat,
                ),
            ],
          ),
        ),
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16),
          child: Container(
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
            decoration: BoxDecoration(
              color: widget.cardColor,
              borderRadius: BorderRadius.circular(12),
              border: Border.all(color: widget.borderColor),
            ),
            child: SwitchListTile(
              contentPadding: EdgeInsets.zero,
              dense: true,
              title: Text(
                'Share "$activeTitle"',
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(
                  fontSize: 13,
                  fontWeight: FontWeight.w600,
                  color: widget.primaryTextColor,
                ),
              ),
              subtitle: Text(
                widget.includeNoteContext
                    ? 'Active note text sent with chat'
                    : 'General chat only',
                style: TextStyle(fontSize: 11, color: widget.mutedTextColor),
              ),
              value: widget.includeNoteContext,
              onChanged: widget.onToggleNoteContext,
            ),
          ),
        ),
        if (widget.error != null)
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 10, 16, 0),
            child: Container(
              width: double.infinity,
              padding: const EdgeInsets.all(10),
              decoration: BoxDecoration(
                color: const Color(0xFFFEF2F2),
                borderRadius: BorderRadius.circular(10),
                border: Border.all(color: const Color(0xFFFECACA)),
              ),
              child: Text(
                widget.error!,
                style: const TextStyle(fontSize: 12, color: Color(0xFFB91C1C)),
              ),
            ),
          ),
        Expanded(
          child: widget.messages.isEmpty
              ? ListView(
                  padding: const EdgeInsets.all(16),
                  children: [
                    Container(
                      padding: const EdgeInsets.all(16),
                      decoration: BoxDecoration(
                        color: widget.cardColor,
                        borderRadius: BorderRadius.circular(16),
                        border: Border.all(color: widget.borderColor),
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            'Ask about your note',
                            style: TextStyle(
                              fontSize: 15,
                              fontWeight: FontWeight.w600,
                              color: widget.primaryTextColor,
                            ),
                          ),
                          const SizedBox(height: 4),
                          Text(
                            'Insert any assistant reply directly into your active note.',
                            style: TextStyle(
                              fontSize: 12,
                              color: widget.mutedTextColor,
                            ),
                          ),
                          const SizedBox(height: 12),
                          for (final prompt in const [
                            'Summarize the active note into 3 crisp action items.',
                            'Turn these rough thoughts into a structured checklist.',
                            'Suggest follow-up questions I might have missed.',
                          ])
                            Padding(
                              padding: const EdgeInsets.only(bottom: 8),
                              child: SizedBox(
                                width: double.infinity,
                                child: OutlinedButton(
                                  onPressed: () => widget.onSendMessage(prompt),
                                  style: OutlinedButton.styleFrom(
                                    alignment: Alignment.centerLeft,
                                    padding: const EdgeInsets.symmetric(
                                      horizontal: 12,
                                      vertical: 12,
                                    ),
                                  ),
                                  child: Text(
                                    prompt,
                                    style: TextStyle(
                                      fontSize: 13,
                                      color: widget.primaryTextColor,
                                    ),
                                  ),
                                ),
                              ),
                            ),
                        ],
                      ),
                    ),
                  ],
                )
              : ListView.builder(
                  padding: const EdgeInsets.all(16),
                  itemCount:
                      widget.messages.length + (widget.isSending ? 1 : 0),
                  itemBuilder: (context, index) {
                    if (index >= widget.messages.length) {
                      return Padding(
                        padding: const EdgeInsets.symmetric(vertical: 6),
                        child: Text(
                          'Thinking...',
                          style: TextStyle(
                            fontSize: 12,
                            color: widget.mutedTextColor,
                          ),
                        ),
                      );
                    }
                    final msg = widget.messages[index];
                    final isUser = msg.role == 'user';
                    return Align(
                      alignment:
                          isUser ? Alignment.centerRight : Alignment.centerLeft,
                      child: Container(
                        margin: const EdgeInsets.only(bottom: 12),
                        constraints: const BoxConstraints(maxWidth: 520),
                        child: Column(
                          crossAxisAlignment: isUser
                              ? CrossAxisAlignment.end
                              : CrossAxisAlignment.start,
                          children: [
                            Container(
                              padding: const EdgeInsets.all(12),
                              decoration: BoxDecoration(
                                color: isUser
                                    ? widget.accentColor
                                    : widget.cardColor,
                                borderRadius: BorderRadius.circular(14),
                                border: isUser
                                    ? null
                                    : Border.all(color: widget.borderColor),
                              ),
                              child: SelectableText(
                                msg.text,
                                style: TextStyle(
                                  fontSize: 14,
                                  height: 1.45,
                                  color: isUser
                                      ? Colors.white
                                      : widget.primaryTextColor,
                                ),
                              ),
                            ),
                            if (!isUser)
                              TextButton.icon(
                                onPressed: () =>
                                    widget.onInsertIntoNote(msg.text),
                                icon: const Icon(Icons.south, size: 14),
                                label: const Text('Insert into Note'),
                              ),
                          ],
                        ),
                      ),
                    );
                  },
                ),
        ),
        Container(
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 12),
          decoration: BoxDecoration(
            border: Border(top: BorderSide(color: widget.borderColor)),
          ),
          child: Row(
            children: [
              Expanded(
                child: TextField(
                  controller: _composer,
                  minLines: 1,
                  maxLines: 3,
                  textInputAction: TextInputAction.send,
                  onSubmitted: (_) => _submit(),
                  style: TextStyle(fontSize: 14, color: widget.primaryTextColor),
                  decoration: InputDecoration(
                    hintText: 'Ask Gemini about your note...',
                    hintStyle: TextStyle(color: widget.mutedTextColor),
                    isDense: true,
                    contentPadding: const EdgeInsets.symmetric(
                      horizontal: 12,
                      vertical: 10,
                    ),
                    border: OutlineInputBorder(
                      borderRadius: BorderRadius.circular(12),
                    ),
                  ),
                ),
              ),
              const SizedBox(width: 8),
              IconButton.filled(
                onPressed: widget.isSending ? null : _submit,
                style: IconButton.styleFrom(
                  backgroundColor: widget.accentColor,
                  foregroundColor: Colors.white,
                ),
                icon: const Icon(Icons.send, size: 18),
              ),
            ],
          ),
        ),
      ],
    );
  }
}

class LiveTranslateView extends StatefulWidget {
  const LiveTranslateView({
    super.key,
    required this.backendUrl,
    required this.accentColor,
    required this.cardColor,
    required this.borderColor,
    required this.primaryTextColor,
    required this.mutedTextColor,
    required this.onInsertIntoNote,
  });

  final String backendUrl;
  final Color accentColor;
  final Color cardColor;
  final Color borderColor;
  final Color primaryTextColor;
  final Color mutedTextColor;
  final ValueChanged<String> onInsertIntoNote;

  @override
  State<LiveTranslateView> createState() => _LiveTranslateViewState();
}

class _LiveTranslateViewState extends State<LiveTranslateView> {
  final AudioRecorder _recorder = AudioRecorder();
  final AudioPlayer _player = AudioPlayer();
  WebSocketChannel? _channel;
  StreamSubscription<Uint8List>? _micSub;
  StreamSubscription<dynamic>? _wsSub;
  StreamSubscription<void>? _playerCompleteSub;

  final List<int> _pcmBuffer = <int>[];
  final List<Uint8List> _wavPlayQueue = <Uint8List>[];
  bool _isPlayingChunk = false;
  Timer? _audioFlushTimer;

  String _targetLang = 'es';
  String _voiceName = '';
  bool _isActive = false;
  String _inputTranscript = '';
  String _outputTranscript = '';
  String? _error;

  static const List<MapEntry<String, String>> _languages = [
    MapEntry('es', 'Spanish'),
    MapEntry('fr', 'French'),
    MapEntry('de', 'German'),
    MapEntry('ja', 'Japanese'),
    MapEntry('ko', 'Korean'),
    MapEntry('zh', 'Chinese'),
    MapEntry('pt', 'Portuguese'),
    MapEntry('it', 'Italian'),
    MapEntry('et', 'Estonian'),
    MapEntry('ar', 'Arabic'),
    MapEntry('hi', 'Hindi'),
  ];

  static const List<MapEntry<String, String>> _voices = [
    MapEntry('', 'Mirror speaker'),
    MapEntry('Kore', 'Kore'),
    MapEntry('Puck', 'Puck'),
    MapEntry('Zephyr', 'Zephyr'),
    MapEntry('Charon', 'Charon'),
    MapEntry('Fenrir', 'Fenrir'),
  ];

  @override
  void initState() {
    super.initState();
    _playerCompleteSub = _player.onPlayerComplete.listen((_) {
      _isPlayingChunk = false;
      _playNextQueuedWav();
    });
  }

  @override
  void dispose() {
    _stopTranslation();
    _playerCompleteSub?.cancel();
    _player.dispose();
    _recorder.dispose();
    super.dispose();
  }

  void _flushBufferedPcmToAudioQueue() {
    if (_pcmBuffer.isEmpty) return;
    final pcmBytes = Uint8List.fromList(_pcmBuffer);
    _pcmBuffer.clear();
    final wav = wrapPcmAsWav(pcmBytes, sampleRate: 24000);
    _wavPlayQueue.add(wav);
    _playNextQueuedWav();
  }

  Future<void> _playNextQueuedWav() async {
    if (_isPlayingChunk || _wavPlayQueue.isEmpty) return;
    _isPlayingChunk = true;
    final nextWav = _wavPlayQueue.removeAt(0);
    try {
      await _player.play(BytesSource(nextWav, mimeType: 'audio/wav'));
    } catch (_) {
      _isPlayingChunk = false;
      if (_wavPlayQueue.isNotEmpty) {
        _playNextQueuedWav();
      }
    }
  }

  Future<void> _startTranslation() async {
    setState(() => _error = null);
    try {
      final hasPerm = await _recorder.hasPermission();
      if (!hasPerm) {
        setState(() => _error = 'Microphone permission is required.');
        return;
      }

      final wsBase = toWebSocketBaseUrl(widget.backendUrl);
      final uri = Uri.parse('$wsBase/ws/translate-live').replace(
        queryParameters: <String, String>{
          'targetLanguageCode': _targetLang,
          if (_voiceName.isNotEmpty) 'voiceName': _voiceName,
        },
      );

      final channel = WebSocketChannel.connect(uri);
      _channel = channel;

      _wsSub = channel.stream.listen(
        (raw) {
          if (!mounted) return;
          try {
            final msg = jsonDecode(raw.toString()) as Map<String, dynamic>;
            if (msg['error'] is String) {
              setState(() => _error = msg['error'] as String);
              _stopTranslation();
              return;
            }
            if (msg['inputTranscript'] is String) {
              final chunk = (msg['inputTranscript'] as String).trim();
              if (chunk.isNotEmpty) {
                setState(() {
                  _inputTranscript = _inputTranscript.isEmpty
                      ? chunk
                      : '$_inputTranscript $chunk';
                });
              }
            }
            if (msg['outputTranscript'] is String) {
              final chunk = (msg['outputTranscript'] as String).trim();
              if (chunk.isNotEmpty) {
                setState(() {
                  _outputTranscript = _outputTranscript.isEmpty
                      ? chunk
                      : '$_outputTranscript $chunk';
                });
              }
            }
            if (msg['audio'] is String) {
              final bytes = base64Decode(msg['audio'] as String);
              _pcmBuffer.addAll(bytes);
              if (_pcmBuffer.length >= 24000) {
                _flushBufferedPcmToAudioQueue();
              }
            }
            if (msg['turnComplete'] == true) {
              _flushBufferedPcmToAudioQueue();
            }
            if (msg['interrupted'] == true) {
              _pcmBuffer.clear();
              _wavPlayQueue.clear();
              _player.stop();
              _isPlayingChunk = false;
            }
          } catch (_) {
            // Ignore malformed socket message
          }
        },
        onError: (Object err) {
          if (!mounted) return;
          setState(() => _error = 'Live translation error: $err');
          _stopTranslation();
        },
        onDone: () {
          if (mounted && _isActive) {
            _stopTranslation();
          }
        },
      );

      final stream = await _recorder.startStream(
        const RecordConfig(
          encoder: AudioEncoder.pcm16bits,
          sampleRate: 16000,
          numChannels: 1,
        ),
      );
      _micSub = stream.listen((pcmChunk) {
        _channel?.sink.add(
          jsonEncode(<String, String>{'audio': base64Encode(pcmChunk)}),
        );
      });

      _audioFlushTimer = Timer.periodic(
        const Duration(milliseconds: 500),
        (_) => _flushBufferedPcmToAudioQueue(),
      );

      if (!mounted) return;
      setState(() => _isActive = true);
    } catch (e) {
      if (!mounted) return;
      setState(() => _error = 'Failed to start live translation: $e');
      _stopTranslation();
    }
  }

  void _stopTranslation() {
    _audioFlushTimer?.cancel();
    _audioFlushTimer = null;
    _micSub?.cancel();
    _micSub = null;
    _wsSub?.cancel();
    _wsSub = null;
    _channel?.sink.close();
    _channel = null;
    _recorder.stop();
    _pcmBuffer.clear();
    _wavPlayQueue.clear();
    _player.stop();
    _isPlayingChunk = false;
    if (mounted) {
      setState(() => _isActive = false);
    } else {
      _isActive = false;
    }
  }

  @override
  Widget build(BuildContext context) {
    return ListView(
      padding: const EdgeInsets.all(20),
      children: [
        Text(
          'Live Speech Translation',
          style: TextStyle(
            fontSize: 20,
            fontWeight: FontWeight.w700,
            color: widget.primaryTextColor,
          ),
        ),
        const SizedBox(height: 2),
        Text(
          'Real-time speech-to-speech interpretation over Gemini Live.',
          style: TextStyle(fontSize: 13, color: widget.mutedTextColor),
        ),
        const SizedBox(height: 12),
        Divider(color: widget.borderColor, height: 1),
        const SizedBox(height: 16),
        Container(
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(
            color: widget.cardColor,
            borderRadius: BorderRadius.circular(16),
            border: Border.all(color: widget.borderColor),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                children: [
                  Expanded(
                    child: DropdownButtonFormField<String>(
                      initialValue: _targetLang,
                      decoration: const InputDecoration(
                        labelText: 'Target Language',
                        isDense: true,
                      ),
                      items: _languages
                          .map(
                            (e) => DropdownMenuItem(
                              value: e.key,
                              child: Text(e.value),
                            ),
                          )
                          .toList(),
                      onChanged: _isActive
                          ? null
                          : (val) {
                              if (val != null) {
                                setState(() => _targetLang = val);
                              }
                            },
                    ),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: DropdownButtonFormField<String>(
                      initialValue: _voiceName,
                      decoration: const InputDecoration(
                        labelText: 'Voice',
                        isDense: true,
                      ),
                      items: _voices
                          .map(
                            (e) => DropdownMenuItem(
                              value: e.key,
                              child: Text(e.value),
                            ),
                          )
                          .toList(),
                      onChanged: _isActive
                          ? null
                          : (val) {
                              if (val != null) {
                                setState(() => _voiceName = val);
                              }
                            },
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 14),
              FilledButton.icon(
                onPressed: _isActive ? _stopTranslation : _startTranslation,
                icon: Icon(_isActive ? Icons.stop : Icons.mic),
                label: Text(
                  _isActive
                      ? 'Stop Live Translate'
                      : 'Start Live Translate',
                ),
                style: FilledButton.styleFrom(
                  backgroundColor: _isActive
                      ? const Color(0xFFDC2626)
                      : widget.accentColor,
                  minimumSize: const Size.fromHeight(44),
                ),
              ),
            ],
          ),
        ),
        if (_error != null) ...[
          const SizedBox(height: 12),
          Text(
            _error!,
            style: const TextStyle(fontSize: 12, color: Color(0xFFB91C1C)),
          ),
        ],
        const SizedBox(height: 14),
        Container(
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(
            color: widget.cardColor,
            borderRadius: BorderRadius.circular(16),
            border: Border.all(color: widget.borderColor),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                'Spoken Original',
                style: TextStyle(
                  fontSize: 12,
                  fontWeight: FontWeight.w600,
                  color: widget.mutedTextColor,
                ),
              ),
              const SizedBox(height: 6),
              SelectableText(
                _inputTranscript.isEmpty
                    ? 'Tap Start Live Translate and speak clearly.'
                    : _inputTranscript,
                style: TextStyle(
                  fontSize: 14,
                  color: widget.primaryTextColor,
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: 12),
        Container(
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(
            color: widget.cardColor,
            borderRadius: BorderRadius.circular(16),
            border: Border.all(color: widget.borderColor),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                'Translated Output',
                style: TextStyle(
                  fontSize: 12,
                  fontWeight: FontWeight.w600,
                  color: widget.mutedTextColor,
                ),
              ),
              const SizedBox(height: 6),
              SelectableText(
                _outputTranscript.isEmpty
                    ? 'Translated speech & text appear here.'
                    : _outputTranscript,
                style: TextStyle(
                  fontSize: 15,
                  color: widget.primaryTextColor,
                ),
              ),
              if (_outputTranscript.isNotEmpty) ...[
                const SizedBox(height: 12),
                FilledButton.icon(
                  onPressed: () => widget.onInsertIntoNote(_outputTranscript),
                  icon: const Icon(Icons.south, size: 16),
                  label: const Text('Insert Translation into Note'),
                  style: FilledButton.styleFrom(
                    backgroundColor: widget.accentColor,
                  ),
                ),
              ],
            ],
          ),
        ),
      ],
    );
  }
}

class ResearchMapView extends StatefulWidget {
  const ResearchMapView({
    super.key,
    required this.backendUrl,
    required this.initialMode,
    required this.initialQuery,
    required this.activeNote,
    required this.accentColor,
    required this.cardColor,
    required this.borderColor,
    required this.primaryTextColor,
    required this.mutedTextColor,
    required this.onInsertIntoNote,
  });

  final String backendUrl;
  final String initialMode; // 'search' | 'maps'
  final String initialQuery;
  final NoteItem? activeNote;
  final Color accentColor;
  final Color cardColor;
  final Color borderColor;
  final Color primaryTextColor;
  final Color mutedTextColor;
  final ValueChanged<String> onInsertIntoNote;

  @override
  State<ResearchMapView> createState() => _ResearchMapViewState();
}

class _ResearchMapViewState extends State<ResearchMapView> {
  late String _mode;
  late final TextEditingController _queryController;
  final TextEditingController _latController = TextEditingController();
  final TextEditingController _lngController = TextEditingController();

  bool _useNoteContext = true;
  bool _isLoading = false;
  String? _error;

  String _searchText = '';
  List<SearchSourceItem> _searchSources = <SearchSourceItem>[];

  String _mapsText = '';
  List<MapsPlaceItem> _mapsPlaces = <MapsPlaceItem>[];

  @override
  void initState() {
    super.initState();
    _mode = widget.initialMode;
    _queryController = TextEditingController(text: widget.initialQuery);
  }

  @override
  void didUpdateWidget(covariant ResearchMapView oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.initialMode != oldWidget.initialMode) {
      _mode = widget.initialMode;
    }
    if (widget.initialQuery != oldWidget.initialQuery &&
        widget.initialQuery.isNotEmpty) {
      _queryController.text = widget.initialQuery;
    }
  }

  @override
  void dispose() {
    _queryController.dispose();
    _latController.dispose();
    _lngController.dispose();
    super.dispose();
  }

  Future<void> _openExternalUrl(String rawUrl) async {
    final uri = Uri.tryParse(rawUrl);
    if (uri != null) {
      await launchUrl(uri, mode: LaunchMode.externalApplication);
    }
  }

  Future<void> _runQuery() async {
    final q = _queryController.text.trim();
    if (q.isEmpty || _isLoading) return;

    setState(() {
      _isLoading = true;
      _error = null;
    });

    final noteContext = _useNoteContext && widget.activeNote != null
        ? '${widget.activeNote!.title}\n${widget.activeNote!.content}'
        : '';

    try {
      if (_mode == 'search') {
        final response = await http
            .post(
              Uri.parse('${widget.backendUrl}/api/ai/search'),
              headers: const <String, String>{
                'Content-Type': 'application/json',
              },
              body: jsonEncode(<String, dynamic>{
                'query': q,
                'noteContext': noteContext,
              }),
            )
            .timeout(const Duration(seconds: 25));

        final decoded = jsonDecode(response.body) as Map<String, dynamic>;
        if (response.statusCode < 200 || response.statusCode >= 300) {
          throw Exception(
            (decoded['error'] as String?) ?? 'Google Search failed.',
          );
        }

        final rawSources = decoded['sources'] as List<dynamic>? ?? <dynamic>[];
        if (!mounted) return;
        setState(() {
          _searchText = (decoded['text'] as String?) ?? '';
          _searchSources = rawSources.map((s) {
            final map = s as Map<String, dynamic>;
            return SearchSourceItem(
              title: (map['title'] as String?) ?? 'Source',
              uri: (map['uri'] as String?) ?? '',
            );
          }).toList();
        });
      } else {
        final lat = double.tryParse(_latController.text.trim());
        final lng = double.tryParse(_lngController.text.trim());
        final response = await http
            .post(
              Uri.parse('${widget.backendUrl}/api/ai/maps'),
              headers: const <String, String>{
                'Content-Type': 'application/json',
              },
              body: jsonEncode(<String, dynamic>{
                'query': q,
                'noteContext': noteContext,
                if (lat != null && lng != null) 'lat': lat,
                if (lat != null && lng != null) 'lng': lng,
              }),
            )
            .timeout(const Duration(seconds: 25));

        final decoded = jsonDecode(response.body) as Map<String, dynamic>;
        if (response.statusCode < 200 || response.statusCode >= 300) {
          throw Exception(
            (decoded['error'] as String?) ?? 'Google Maps search failed.',
          );
        }

        final rawPlaces = decoded['places'] as List<dynamic>? ?? <dynamic>[];
        if (!mounted) return;
        setState(() {
          _mapsText = (decoded['text'] as String?) ?? '';
          _mapsPlaces = rawPlaces.map((p) {
            final map = p as Map<String, dynamic>;
            final rawSnippets =
                map['reviewSnippets'] as List<dynamic>? ?? <dynamic>[];
            return MapsPlaceItem(
              title: (map['title'] as String?) ?? 'Google Maps Place',
              uri: (map['uri'] as String?) ?? '',
              placeId: (map['placeId'] as String?) ?? '',
              text: (map['text'] as String?) ?? '',
              reviewSnippets: rawSnippets.map((r) {
                final rm = r as Map<String, dynamic>;
                return MapsReviewSnippetItem(
                  title: (rm['title'] as String?) ?? '',
                  googleMapsUri: (rm['googleMapsUri'] as String?) ?? '',
                );
              }).toList(),
            );
          }).toList();
        });
      }
    } catch (e) {
      if (!mounted) return;
      setState(() => _error = e.toString().replaceFirst('Exception: ', ''));
    } finally {
      if (mounted) setState(() => _isLoading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return ListView(
      padding: const EdgeInsets.all(20),
      children: [
        Text(
          'Search & Google Maps',
          style: TextStyle(
            fontSize: 20,
            fontWeight: FontWeight.w700,
            color: widget.primaryTextColor,
          ),
        ),
        const SizedBox(height: 4),
        SegmentedButton<String>(
          segments: const [
            ButtonSegment(value: 'search', label: Text('Web Search')),
            ButtonSegment(value: 'maps', label: Text('Google Maps')),
          ],
          selected: <String>{_mode},
          onSelectionChanged: (sel) => setState(() => _mode = sel.first),
        ),
        const SizedBox(height: 14),
        TextField(
          controller: _queryController,
          textInputAction: TextInputAction.search,
          onSubmitted: (_) => _runQuery(),
          decoration: InputDecoration(
            hintText: _mode == 'search'
                ? 'Search current web info...'
                : 'Find coffee shops, stores, or restaurants...',
            border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
          ),
        ),
        if (_mode == 'maps') ...[
          const SizedBox(height: 10),
          Row(
            children: [
              Expanded(
                child: TextField(
                  controller: _latController,
                  keyboardType:
                      const TextInputType.numberWithOptions(decimal: true, signed: true),
                  decoration: InputDecoration(
                    labelText: 'Lat (optional)',
                    isDense: true,
                    border: OutlineInputBorder(
                      borderRadius: BorderRadius.circular(10),
                    ),
                  ),
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: TextField(
                  controller: _lngController,
                  keyboardType:
                      const TextInputType.numberWithOptions(decimal: true, signed: true),
                  decoration: InputDecoration(
                    labelText: 'Lng (optional)',
                    isDense: true,
                    border: OutlineInputBorder(
                      borderRadius: BorderRadius.circular(10),
                    ),
                  ),
                ),
              ),
            ],
          ),
        ],
        const SizedBox(height: 8),
        CheckboxListTile(
          contentPadding: EdgeInsets.zero,
          dense: true,
          value: _useNoteContext,
          onChanged: (v) => setState(() => _useNoteContext = v ?? true),
          title: Text(
            'Use active note as context',
            style: TextStyle(fontSize: 13, color: widget.primaryTextColor),
          ),
        ),
        FilledButton.icon(
          onPressed: _isLoading ? null : _runQuery,
          icon: _isLoading
              ? const SizedBox(
                  width: 16,
                  height: 16,
                  child: CircularProgressIndicator(strokeWidth: 2),
                )
              : const Icon(Icons.search),
          label: Text(_isLoading ? 'Searching...' : 'Search'),
          style: FilledButton.styleFrom(
            backgroundColor: widget.accentColor,
            minimumSize: const Size.fromHeight(44),
          ),
        ),
        if (_error != null) ...[
          const SizedBox(height: 12),
          Text(
            _error!,
            style: const TextStyle(fontSize: 12, color: Color(0xFFB91C1C)),
          ),
        ],
        if (_mode == 'search' && _searchText.isNotEmpty) ...[
          const SizedBox(height: 16),
          Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              color: widget.cardColor,
              borderRadius: BorderRadius.circular(16),
              border: Border.all(color: widget.borderColor),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                SelectableText(
                  _searchText,
                  style: TextStyle(
                    fontSize: 14,
                    height: 1.45,
                    color: widget.primaryTextColor,
                  ),
                ),
                const SizedBox(height: 10),
                FilledButton.icon(
                  onPressed: () {
                    final refs = _searchSources
                        .take(4)
                        .map((s) => '- ${s.title}: ${s.uri}')
                        .join('\n');
                    widget.onInsertIntoNote(
                      refs.isEmpty ? _searchText : '$_searchText\n\nSources:\n$refs',
                    );
                  },
                  icon: const Icon(Icons.south, size: 16),
                  label: const Text('Insert into Note'),
                  style: FilledButton.styleFrom(
                    backgroundColor: widget.accentColor,
                  ),
                ),
              ],
            ),
          ),
        ],
        if (_mode == 'search' && _searchSources.isNotEmpty) ...[
          const SizedBox(height: 12),
          ..._searchSources.map(
            (src) => ListTile(
              dense: true,
              title: Text(src.title, maxLines: 1, overflow: TextOverflow.ellipsis),
              subtitle: Text(src.uri, maxLines: 1, overflow: TextOverflow.ellipsis),
              trailing: const Icon(Icons.open_in_new, size: 16),
              onTap: () => _openExternalUrl(src.uri),
            ),
          ),
        ],
        if (_mode == 'maps' && _mapsText.isNotEmpty) ...[
          const SizedBox(height: 16),
          Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              color: widget.cardColor,
              borderRadius: BorderRadius.circular(16),
              border: Border.all(color: widget.borderColor),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                SelectableText(
                  _mapsText,
                  style: TextStyle(
                    fontSize: 14,
                    height: 1.45,
                    color: widget.primaryTextColor,
                  ),
                ),
                const SizedBox(height: 10),
                FilledButton.icon(
                  onPressed: () {
                    final links = _mapsPlaces
                        .map((p) => p.uri.isEmpty ? '- ${p.title}' : '- ${p.title}: ${p.uri}')
                        .join('\n');
                    widget.onInsertIntoNote(
                      links.isEmpty ? _mapsText : '$_mapsText\n\nGoogle Maps:\n$links',
                    );
                  },
                  icon: const Icon(Icons.south, size: 16),
                  label: const Text('Insert into Note'),
                  style: FilledButton.styleFrom(
                    backgroundColor: widget.accentColor,
                  ),
                ),
              ],
            ),
          ),
        ],
        if (_mode == 'maps' && _mapsPlaces.isNotEmpty) ...[
          const SizedBox(height: 12),
          ..._mapsPlaces.map(
            (place) => Container(
              margin: const EdgeInsets.only(bottom: 10),
              padding: const EdgeInsets.all(14),
              decoration: BoxDecoration(
                color: widget.cardColor,
                borderRadius: BorderRadius.circular(14),
                border: Border.all(color: widget.borderColor),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  InkWell(
                    onTap: place.uri.isEmpty
                        ? null
                        : () => _openExternalUrl(place.uri),
                    child: Row(
                      children: [
                        Expanded(
                          child: Text(
                            place.title,
                            style: TextStyle(
                              fontSize: 15,
                              fontWeight: FontWeight.w600,
                              color: place.uri.isNotEmpty
                                  ? widget.accentColor
                                  : widget.primaryTextColor,
                            ),
                          ),
                        ),
                        if (place.uri.isNotEmpty)
                          const Icon(Icons.open_in_new, size: 16),
                      ],
                    ),
                  ),
                  if (place.text.isNotEmpty) ...[
                    const SizedBox(height: 4),
                    Text(
                      place.text,
                      style: TextStyle(
                        fontSize: 12,
                        color: widget.mutedTextColor,
                      ),
                    ),
                  ],
                  for (final snippet in place.reviewSnippets)
                    if (snippet.title.isNotEmpty ||
                        snippet.googleMapsUri.isNotEmpty)
                      Padding(
                        padding: const EdgeInsets.only(top: 6),
                        child: InkWell(
                          onTap: snippet.googleMapsUri.isEmpty
                              ? null
                              : () => _openExternalUrl(snippet.googleMapsUri),
                          child: Text(
                            'Review: ${snippet.title.isEmpty ? "View on Google Maps" : snippet.title}',
                            style: TextStyle(
                              fontSize: 12,
                              color: widget.accentColor,
                            ),
                          ),
                        ),
                      ),
                ],
              ),
            ),
          ),
        ],
      ],
    );
  }
}

class TriageView extends StatelessWidget {
  const TriageView({
    super.key,
    required this.notes,
    required this.triageByNoteId,
    required this.isScoring,
    required this.error,
    required this.accentColor,
    required this.cardColor,
    required this.borderColor,
    required this.primaryTextColor,
    required this.mutedTextColor,
    required this.onScoreAllNotes,
    required this.onSortNotesByPriority,
    required this.onOpenNote,
  });

  final List<NoteItem> notes;
  final Map<String, NoteTriageResult> triageByNoteId;
  final bool isScoring;
  final String? error;
  final Color accentColor;
  final Color cardColor;
  final Color borderColor;
  final Color primaryTextColor;
  final Color mutedTextColor;
  final VoidCallback onScoreAllNotes;
  final VoidCallback onSortNotesByPriority;
  final ValueChanged<String> onOpenNote;

  @override
  Widget build(BuildContext context) {
    final sortedEntries = notes
        .map((n) => MapEntry<NoteItem, NoteTriageResult?>(n, triageByNoteId[n.id]))
        .toList()
      ..sort((a, b) {
        final sA = a.value?.urgencyScore ?? -1;
        final sB = b.value?.urgencyScore ?? -1;
        return sB.compareTo(sA);
      });

    return ListView(
      padding: const EdgeInsets.all(20),
      children: [
        Text(
          'Sort, Score & Decide',
          style: TextStyle(
            fontSize: 20,
            fontWeight: FontWeight.w700,
            color: primaryTextColor,
          ),
        ),
        const SizedBox(height: 2),
        Text(
          'Calibrated priority & category triage using Gemini Decisions.',
          style: TextStyle(fontSize: 13, color: mutedTextColor),
        ),
        const SizedBox(height: 12),
        Row(
          children: [
            Expanded(
              child: FilledButton.icon(
                onPressed: isScoring || notes.isEmpty ? null : onScoreAllNotes,
                icon: isScoring
                    ? const SizedBox(
                        width: 14,
                        height: 14,
                        child: CircularProgressIndicator(strokeWidth: 2),
                      )
                    : const Icon(Icons.auto_awesome, size: 16),
                label: Text(isScoring ? 'Scoring...' : 'Score All Notes'),
                style: FilledButton.styleFrom(backgroundColor: accentColor),
              ),
            ),
            if (triageByNoteId.isNotEmpty) ...[
              const SizedBox(width: 8),
              OutlinedButton.icon(
                onPressed: onSortNotesByPriority,
                icon: const Icon(Icons.sort, size: 16),
                label: const Text('Sort List'),
              ),
            ],
          ],
        ),
        if (error != null) ...[
          const SizedBox(height: 12),
          Text(
            error!,
            style: const TextStyle(fontSize: 12, color: Color(0xFFB91C1C)),
          ),
        ],
        const SizedBox(height: 16),
        ...sortedEntries.map((entry) {
          final note = entry.key;
          final triage = entry.value;
          return Container(
            margin: const EdgeInsets.only(bottom: 12),
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(
              color: cardColor,
              borderRadius: BorderRadius.circular(14),
              border: Border.all(color: borderColor),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Expanded(
                      child: Text(
                        note.title.trim().isEmpty
                            ? 'Untitled note'
                            : note.title,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(
                          fontSize: 15,
                          fontWeight: FontWeight.w600,
                          color: primaryTextColor,
                        ),
                      ),
                    ),
                    TextButton(
                      onPressed: () => onOpenNote(note.id),
                      child: const Text('Open Note'),
                    ),
                  ],
                ),
                if (triage != null)
                  Text(
                    'Category: ${triage.category} · Priority: ${triage.urgencyLabel} (${triage.urgencyScore.toStringAsFixed(1)}/${triage.urgencyMax}) · Actionable: ${(triage.actionableProb * 100).round()}%',
                    style: TextStyle(fontSize: 12, color: mutedTextColor),
                  )
                else
                  Text(
                    'Not scored yet',
                    style: TextStyle(fontSize: 12, color: mutedTextColor),
                  ),
              ],
            ),
          );
        }),
      ],
    );
  }
}
