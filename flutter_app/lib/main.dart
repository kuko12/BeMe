import 'dart:async';
import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;
import 'package:material_ui/material_ui.dart';
import 'package:record/record.dart';
import 'package:shared_preferences/shared_preferences.dart';

const String _envApiBaseUrl = String.fromEnvironment('API_BASE_URL');

void main() {
  runApp(const NotepadApp());
}

enum AlertCadence { immediate, hourly, daily }

class NoteItem {
  NoteItem({
    required this.id,
    required this.title,
    required this.content,
    required this.updatedAt,
  });

  factory NoteItem.fromJson(Map<String, dynamic> json) {
    return NoteItem(
      id: (json['id'] as String?) ??
          'note-${DateTime.now().millisecondsSinceEpoch}',
      title: (json['title'] as String?) ?? '',
      content: (json['content'] as String?) ?? '',
      updatedAt: (json['updatedAt'] as String?) ?? 'Saved',
    );
  }

  Map<String, dynamic> toJson() => <String, dynamic>{
        'id': id,
        'title': title,
        'content': content,
        'updatedAt': updatedAt,
      };

  final String id;
  String title;
  String content;
  String updatedAt;
}

class AlertItem {
  AlertItem({
    required this.id,
    required this.noteId,
    required this.category,
    required this.dueLabel,
    required this.title,
    required this.summary,
  });

  factory AlertItem.fromJson(Map<String, dynamic> json) {
    return AlertItem(
      id: (json['id'] as String?) ??
          'alert-${DateTime.now().millisecondsSinceEpoch}',
      noteId: (json['noteId'] as String?) ?? '',
      category: (json['category'] as String?) ?? 'Reminder',
      dueLabel: (json['dueLabel'] as String?) ?? 'Upcoming',
      title: (json['title'] as String?) ?? 'Note reminder',
      summary: (json['summary'] as String?) ?? '',
    );
  }

  Map<String, dynamic> toJson() => <String, dynamic>{
        'id': id,
        'noteId': noteId,
        'category': category,
        'dueLabel': dueLabel,
        'title': title,
        'summary': summary,
      };

  final String id;
  final String noteId;
  final String category;
  final String dueLabel;
  final String title;
  final String summary;
}

class UiColorPreset {
  const UiColorPreset({
    required this.label,
    required this.color,
  });

  final String label;
  final Color color;
}

class NotepadApp extends StatefulWidget {
  const NotepadApp({super.key});

  @override
  State<NotepadApp> createState() => _NotepadAppState();
}

class _NotepadAppState extends State<NotepadApp> {
  final SharedPreferencesAsync _prefs = SharedPreferencesAsync();
  bool _darkMode = false;
  Color _accentColor = const Color(0xFF2563EB);

  @override
  void initState() {
    super.initState();
    _loadTheme();
  }

  Future<void> _loadTheme() async {
    final savedDark = await _prefs.getBool('notefy_dark_mode');
    final savedAccent = await _prefs.getInt('notefy_accent_argb');
    if (!mounted) return;
    setState(() {
      if (savedDark != null) _darkMode = savedDark;
      if (savedAccent != null) _accentColor = Color(savedAccent);
    });
  }

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      debugShowCheckedModeBanner: false,
      themeMode: _darkMode ? ThemeMode.dark : ThemeMode.light,
      theme: ThemeData(
        useMaterial3: true,
        colorScheme: ColorScheme.fromSeed(
          seedColor: _accentColor,
          brightness: Brightness.light,
          surface: Colors.white,
        ),
        scaffoldBackgroundColor: Colors.white,
      ),
      darkTheme: ThemeData(
        useMaterial3: true,
        colorScheme: ColorScheme.fromSeed(
          seedColor: _accentColor,
          brightness: Brightness.dark,
          surface: const Color(0xFF020617),
        ),
        scaffoldBackgroundColor: const Color(0xFF020617),
      ),
      home: NotepadShellPage(
        darkMode: _darkMode,
        accentColor: _accentColor,
        onToggleDarkMode: (value) {
          setState(() => _darkMode = value);
          _prefs.setBool('notefy_dark_mode', value);
        },
        onSelectAccentColor: (color) {
          setState(() => _accentColor = color);
          _prefs.setInt('notefy_accent_argb', color.toARGB32());
        },
      ),
    );
  }
}

class NotepadShellPage extends StatefulWidget {
  const NotepadShellPage({
    super.key,
    required this.darkMode,
    required this.accentColor,
    required this.onToggleDarkMode,
    required this.onSelectAccentColor,
  });

  final bool darkMode;
  final Color accentColor;
  final ValueChanged<bool> onToggleDarkMode;
  final ValueChanged<Color> onSelectAccentColor;

  @override
  State<NotepadShellPage> createState() => _NotepadShellPageState();
}

class _NotepadShellPageState extends State<NotepadShellPage> {
  final SharedPreferencesAsync _prefs = SharedPreferencesAsync();
  final GlobalKey<ScaffoldState> _scaffoldKey = GlobalKey<ScaffoldState>();
  final TextEditingController _titleController = TextEditingController();
  final TextEditingController _bodyController = TextEditingController();
  final TextEditingController _searchController = TextEditingController();
  late final TextEditingController _serverUrlController;

  final AudioRecorder _audioRecorder = AudioRecorder();
  StreamSubscription<Uint8List>? _audioSub;
  final List<Uint8List> _recordedChunks = <Uint8List>[];

  int _selectedSection = 0;
  bool _isRecording = false;
  bool _isTranscribing = false;
  bool _isAnalyzingNotes = false;
  bool _isTestingServer = false;
  String? _aiError;
  String? _serverStatus;
  String _searchQuery = '';
  Timer? _analyzeDebounce;

  String get _defaultBackendBaseUrl {
    if (_envApiBaseUrl.trim().isNotEmpty) {
      return _envApiBaseUrl.trim();
    }
    if (!kIsWeb && defaultTargetPlatform == TargetPlatform.android) {
      return 'http://10.0.2.2:3000';
    }
    return 'http://localhost:3000';
  }

  String get _resolvedBackendUrl {
    final raw = _serverUrlController.text.trim();
    final base = raw.isEmpty ? _defaultBackendBaseUrl : raw;
    return base.endsWith('/') ? base.substring(0, base.length - 1) : base;
  }

  // Text formatting state
  double _fontSize = 16;
  bool _isBold = false;
  bool _isItalic = false;
  bool _isUnderline = false;
  bool _isStrikethrough = false;
  TextAlign _textAlign = TextAlign.left;

  // Undo / Redo history for active note body
  final List<String> _undoStack = <String>[];
  final List<String> _redoStack = <String>[];
  String _lastRecordedText = '';
  bool _suppressHistoryTracking = false;

  // AI Assistant preferences
  bool _proactiveReminders = true;
  bool _morningDigest = true;
  bool _deadlineDetection = true;
  AlertCadence _cadence = AlertCadence.immediate;

  final List<NoteItem> _notes = <NoteItem>[
    NoteItem(
      id: 'note-1',
      title: 'Project Kickoff Checklist',
      content:
          'Review design tokens before 3:00 PM.\nConfirm milestone dates with the mobile team and prepare the layout walkthrough.',
      updatedAt: 'Today · 09:30 AM',
    ),
    NoteItem(
      id: 'note-2',
      title: 'Groceries & Errands',
      content:
          'Pick up espresso beans, oat milk, and notebook refills on the way home at 6:00 PM.',
      updatedAt: 'Yesterday · 05:15 PM',
    ),
    NoteItem(
      id: 'note-3',
      title: 'Reading & Ideas',
      content:
          'Capture quick voice-to-text thoughts for next week’s product sprint and reminder cadence.',
      updatedAt: 'Dec 7 · 11:20 AM',
    ),
  ];

  final List<AlertItem> _alerts = <AlertItem>[
    AlertItem(
      id: 'alert-1',
      noteId: 'note-1',
      category: 'Reminder',
      dueLabel: 'Today 3:00 PM',
      title: 'Design token review upcoming',
      summary:
          'Detected in "Project Kickoff Checklist". Want to open your note before the meeting?',
    ),
    AlertItem(
      id: 'alert-2',
      noteId: 'note-2',
      category: 'Errand',
      dueLabel: 'Today 6:00 PM',
      title: 'Evening pickup list ready',
      summary:
          '3 items noted in "Groceries & Errands" scheduled for your commute home.',
    ),
  ];

  late String _activeNoteId;

  static const List<UiColorPreset> _uiColors = <UiColorPreset>[
    UiColorPreset(label: 'Blue', color: Color(0xFF2563EB)),
    UiColorPreset(label: 'Emerald', color: Color(0xFF059669)),
    UiColorPreset(label: 'Rose', color: Color(0xFFE11D48)),
    UiColorPreset(label: 'Amber', color: Color(0xFFD97706)),
    UiColorPreset(label: 'Teal', color: Color(0xFF0D9488)),
    UiColorPreset(label: 'Graphite', color: Color(0xFF334155)),
  ];

  @override
  void initState() {
    super.initState();
    _serverUrlController = TextEditingController(text: _defaultBackendBaseUrl);
    _activeNoteId = _notes.first.id;
    _loadNoteIntoControllers(_notes.first);
    _titleController.addListener(_onTitleChanged);
    _bodyController.addListener(_onBodyChanged);
    _loadPersistedState();
  }

  Future<void> _loadPersistedState() async {
    try {
      final notesJson = await _prefs.getString('notefy_notes_v1');
      final alertsJson = await _prefs.getString('notefy_alerts_v1');
      final savedActiveId = await _prefs.getString('notefy_active_note_id');
      final savedProactive = await _prefs.getBool('notefy_proactive');
      final savedDigest = await _prefs.getBool('notefy_digest');
      final savedDeadline = await _prefs.getBool('notefy_deadline');
      final savedCadenceIndex = await _prefs.getInt('notefy_cadence');
      final savedServerUrl = await _prefs.getString('notefy_server_url');

      if (!mounted) return;
      setState(() {
        if (notesJson != null && notesJson.isNotEmpty) {
          final decoded = jsonDecode(notesJson) as List<dynamic>;
          _notes
            ..clear()
            ..addAll(
              decoded.map(
                (item) => NoteItem.fromJson(item as Map<String, dynamic>),
              ),
            );
        }
        if (alertsJson != null && alertsJson.isNotEmpty) {
          final decoded = jsonDecode(alertsJson) as List<dynamic>;
          _alerts
            ..clear()
            ..addAll(
              decoded.map(
                (item) => AlertItem.fromJson(item as Map<String, dynamic>),
              ),
            );
        }
        if (savedActiveId != null &&
            _notes.any((n) => n.id == savedActiveId)) {
          _activeNoteId = savedActiveId;
        } else if (_notes.isNotEmpty) {
          _activeNoteId = _notes.first.id;
        } else {
          _activeNoteId = '';
        }
        if (savedProactive != null) _proactiveReminders = savedProactive;
        if (savedDigest != null) _morningDigest = savedDigest;
        if (savedDeadline != null) _deadlineDetection = savedDeadline;
        if (savedCadenceIndex != null &&
            savedCadenceIndex >= 0 &&
            savedCadenceIndex < AlertCadence.values.length) {
          _cadence = AlertCadence.values[savedCadenceIndex];
        }
        if (savedServerUrl != null && savedServerUrl.trim().isNotEmpty) {
          _serverUrlController.text = savedServerUrl.trim();
        }
      });
      _loadNoteIntoControllers(_activeNote);
    } catch (_) {
      // Ignore corrupt local cache and fall back to defaults.
    }
  }

  Future<void> _persistNotesAndAlerts() async {
    await _prefs.setString(
      'notefy_notes_v1',
      jsonEncode(_notes.map((n) => n.toJson()).toList()),
    );
    await _prefs.setString(
      'notefy_alerts_v1',
      jsonEncode(_alerts.map((a) => a.toJson()).toList()),
    );
    await _prefs.setString('notefy_active_note_id', _activeNoteId);
  }

  Future<void> _persistPreferences() async {
    await _prefs.setBool('notefy_proactive', _proactiveReminders);
    await _prefs.setBool('notefy_digest', _morningDigest);
    await _prefs.setBool('notefy_deadline', _deadlineDetection);
    await _prefs.setInt('notefy_cadence', _cadence.index);
    await _prefs.setString('notefy_server_url', _serverUrlController.text.trim());
  }

  @override
  void dispose() {
    _analyzeDebounce?.cancel();
    _audioSub?.cancel();
    _audioRecorder.dispose();
    _titleController.removeListener(_onTitleChanged);
    _bodyController.removeListener(_onBodyChanged);
    _titleController.dispose();
    _bodyController.dispose();
    _searchController.dispose();
    _serverUrlController.dispose();
    super.dispose();
  }

  NoteItem? get _activeNote {
    for (final note in _notes) {
      if (note.id == _activeNoteId) return note;
    }
    return _notes.isNotEmpty ? _notes.first : null;
  }

  void _loadNoteIntoControllers(NoteItem? note) {
    _suppressHistoryTracking = true;
    _titleController.text = note?.title ?? '';
    _bodyController.text = note?.content ?? '';
    _lastRecordedText = _bodyController.text;
    _undoStack.clear();
    _redoStack.clear();
    _suppressHistoryTracking = false;
  }

  void _onTitleChanged() {
    final current = _activeNote;
    if (current == null) return;
    if (current.title != _titleController.text) {
      setState(() {
        current.title = _titleController.text;
        current.updatedAt = 'Edited just now';
      });
      _persistNotesAndAlerts();
      _scheduleAiAnalysis();
    }
  }

  void _onBodyChanged() {
    final current = _activeNote;
    if (current == null) return;
    final newText = _bodyController.text;
    if (!_suppressHistoryTracking && newText != _lastRecordedText) {
      _undoStack.add(_lastRecordedText);
      if (_undoStack.length > 50) {
        _undoStack.removeAt(0);
      }
      _redoStack.clear();
      _lastRecordedText = newText;
    }
    if (current.content != newText) {
      setState(() {
        current.content = newText;
        current.updatedAt = 'Edited just now';
      });
      _persistNotesAndAlerts();
      _scheduleAiAnalysis();
    }
  }

  void _scheduleAiAnalysis() {
    _analyzeDebounce?.cancel();
    if (!_proactiveReminders && !_morningDigest && !_deadlineDetection) {
      return;
    }
    _analyzeDebounce = Timer(const Duration(milliseconds: 1800), () {
      _analyzeNotes(notifyOnNew: true);
    });
  }

  Future<void> _analyzeNotes({bool notifyOnNew = true}) async {
    if (_isAnalyzingNotes) return;
    if (!_proactiveReminders && !_morningDigest && !_deadlineDetection) {
      setState(() {
        _alerts.clear();
        _aiError = null;
      });
      return;
    }

    setState(() {
      _isAnalyzingNotes = true;
      _aiError = null;
    });

    try {
      final response = await http
          .post(
            Uri.parse('$_resolvedBackendUrl/api/analyze-notes'),
            headers: const <String, String>{
              'Content-Type': 'application/json',
            },
            body: jsonEncode(<String, dynamic>{
              'notes': _notes
                  .map(
                    (n) => <String, String>{
                      'id': n.id,
                      'title': n.title,
                      'content': n.content,
                    },
                  )
                  .toList(),
              'preferences': <String, bool>{
                'proactiveReminders': _proactiveReminders,
                'morningDigest': _morningDigest,
                'deadlineDetection': _deadlineDetection,
              },
            }),
          )
          .timeout(const Duration(seconds: 25));

      final decoded = jsonDecode(response.body) as Map<String, dynamic>;
      if (response.statusCode < 200 || response.statusCode >= 300) {
        throw Exception(
          (decoded['error'] as String?) ?? 'AI note analysis failed.',
        );
      }

      final previousKeys = _alerts
          .map((a) => '${a.noteId}:${a.title.toLowerCase()}')
          .toSet();

      final rawAlerts = (decoded['alerts'] as List<dynamic>? ?? <dynamic>[]);
      final parsedAlerts = rawAlerts.map((item) {
        final map = item as Map<String, dynamic>;
        return AlertItem(
          id: (map['id'] as String?) ??
              'alert-${DateTime.now().millisecondsSinceEpoch}',
          noteId: (map['noteId'] as String?) ??
              (_notes.isNotEmpty ? _notes.first.id : ''),
          category: (map['category'] as String?) ?? 'Reminder',
          dueLabel: (map['dueLabel'] as String?) ?? 'Upcoming',
          title: (map['title'] as String?) ?? 'Note reminder',
          summary: (map['summary'] as String?) ?? '',
        );
      }).toList();

      AlertItem? newestAlert;
      for (final alert in parsedAlerts) {
        if (!previousKeys
            .contains('${alert.noteId}:${alert.title.toLowerCase()}')) {
          newestAlert = alert;
          break;
        }
      }

      if (!mounted) return;
      setState(() {
        _alerts
          ..clear()
          ..addAll(parsedAlerts);
      });
      _persistNotesAndAlerts();

      if (notifyOnNew && newestAlert != null) {
        final target = newestAlert;
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text('${target.category}: ${target.title}'),
            action: SnackBarAction(
              label: 'Open Note',
              onPressed: () => _selectNote(target.noteId),
            ),
          ),
        );
      }
    } catch (error) {
      if (!mounted) return;
      final friendly = _formatAiError(error);
      setState(() {
        _aiError = friendly;
      });
    } finally {
      if (mounted) {
        setState(() {
          _isAnalyzingNotes = false;
        });
      }
    }
  }

  String _formatAiError(Object error) {
    final raw = error.toString();
    if (raw.contains('Connection refused') ||
        raw.contains('Failed host lookup') ||
        raw.contains('ClientException') ||
        raw.contains('TimeoutException') ||
        raw.contains('XMLHttpRequest error')) {
      return 'Cannot reach AI server at $_resolvedBackendUrl. Start the backend with "npm run dev" (with GEMINI_API_KEY in .env) or update the AI Server URL in Settings.';
    }
    return raw.replaceFirst('Exception: ', '');
  }

  Future<void> _testServerConnection() async {
    if (_isTestingServer) return;
    setState(() {
      _isTestingServer = true;
      _serverStatus = null;
    });

    try {
      final response = await http
          .get(Uri.parse('$_resolvedBackendUrl/api/health'))
          .timeout(const Duration(seconds: 8));
      if (!mounted) return;
      if (response.statusCode >= 200 && response.statusCode < 300) {
        final decoded = jsonDecode(response.body) as Map<String, dynamic>;
        final hasKey = decoded['hasGeminiKey'] == true;
        setState(() {
          _serverStatus = hasKey
              ? 'Connected to AI server (GEMINI_API_KEY configured).'
              : 'Server reachable, but GEMINI_API_KEY is missing in .env.';
        });
      } else {
        setState(() {
          _serverStatus =
              'Server responded with HTTP ${response.statusCode}.';
        });
      }
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _serverStatus = _formatAiError(error);
      });
    } finally {
      if (mounted) {
        setState(() => _isTestingServer = false);
      }
    }
  }

  void _selectNote(String noteId) {
    final target = _notes.firstWhere(
      (n) => n.id == noteId,
      orElse: () => _notes.first,
    );
    setState(() {
      _activeNoteId = target.id;
      _selectedSection = 0;
    });
    _loadNoteIntoControllers(target);
    _persistNotesAndAlerts();
  }

  void _createNewNote() {
    final newNote = NoteItem(
      id: 'note-${DateTime.now().millisecondsSinceEpoch}',
      title: '',
      content: '',
      updatedAt: 'Just now',
    );
    setState(() {
      _notes.insert(0, newNote);
      _activeNoteId = newNote.id;
      _selectedSection = 0;
    });
    _loadNoteIntoControllers(newNote);
    _persistNotesAndAlerts();
  }

  void _deleteNote(String noteId) {
    setState(() {
      _notes.removeWhere((n) => n.id == noteId);
      if (_activeNoteId == noteId) {
        _activeNoteId = _notes.isNotEmpty ? _notes.first.id : '';
        _loadNoteIntoControllers(_activeNote);
      }
    });
    _persistNotesAndAlerts();
  }

  void _insertLinePrefix(String prefix, {bool numbered = false}) {
    final text = _bodyController.text;
    final selection = _bodyController.selection;
    final cursor = selection.isValid ? selection.baseOffset : text.length;
    final lineStart = cursor == 0 ? 0 : text.lastIndexOf('\n', cursor - 1) + 1;
    final linePrefix = numbered ? '1. ' : prefix;
    final updated =
        text.substring(0, lineStart) + linePrefix + text.substring(lineStart);
    _bodyController.value = TextEditingValue(
      text: updated,
      selection: TextSelection.collapsed(offset: cursor + linePrefix.length),
    );
  }

  void _undo() {
    if (_undoStack.isEmpty) return;
    final previous = _undoStack.removeLast();
    _redoStack.add(_bodyController.text);
    _suppressHistoryTracking = true;
    _lastRecordedText = previous;
    _bodyController.value = TextEditingValue(
      text: previous,
      selection: TextSelection.collapsed(offset: previous.length),
    );
    _suppressHistoryTracking = false;
    setState(() {
      _activeNote?.content = previous;
    });
  }

  void _redo() {
    if (_redoStack.isEmpty) return;
    final next = _redoStack.removeLast();
    _undoStack.add(_bodyController.text);
    _suppressHistoryTracking = true;
    _lastRecordedText = next;
    _bodyController.value = TextEditingValue(
      text: next,
      selection: TextSelection.collapsed(offset: next.length),
    );
    _suppressHistoryTracking = false;
    setState(() {
      _activeNote?.content = next;
    });
  }

  void _clearFormatting() {
    setState(() {
      _fontSize = 16;
      _isBold = false;
      _isItalic = false;
      _isUnderline = false;
      _isStrikethrough = false;
      _textAlign = TextAlign.left;
    });
  }

  Future<void> _toggleVoiceRecording() async {
    if (_isTranscribing) return;
    if (_isRecording) {
      await _stopAndTranscribe();
    } else {
      await _startRecording();
    }
  }

  Future<void> _startRecording() async {
    try {
      final hasPermission = await _audioRecorder.hasPermission();
      if (!hasPermission) {
        if (!mounted) return;
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text(
              'Microphone permission is required to record voice notes.',
            ),
          ),
        );
        return;
      }

      _recordedChunks.clear();
      const config = RecordConfig(
        encoder: AudioEncoder.pcm16bits,
        sampleRate: 16000,
        numChannels: 1,
      );

      final stream = await _audioRecorder.startStream(config);
      _audioSub?.cancel();
      _audioSub = stream.listen(
        (chunk) => _recordedChunks.add(chunk),
        onError: (Object error) {
          if (!mounted) return;
          setState(() {
            _isRecording = false;
            _aiError = 'Microphone stream error: $error';
          });
        },
      );

      if (!mounted) return;
      setState(() {
        _isRecording = true;
        _aiError = null;
      });
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _isRecording = false;
      });
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text('Could not start voice recording: $error'),
        ),
      );
    }
  }

  Future<void> _stopAndTranscribe() async {
    setState(() {
      _isRecording = false;
      _isTranscribing = true;
      _aiError = null;
    });

    try {
      await _audioSub?.cancel();
      _audioSub = null;
      await _audioRecorder.stop();

      final totalBytes = _recordedChunks.fold<int>(
        0,
        (sum, chunk) => sum + chunk.length,
      );
      if (totalBytes < 800) {
        if (!mounted) return;
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text(
              'No audio captured. Hold or speak clearly before tapping stop.',
            ),
          ),
        );
        return;
      }

      final pcmBytes = Uint8List(totalBytes);
      var offset = 0;
      for (final chunk in _recordedChunks) {
        pcmBytes.setRange(offset, offset + chunk.length, chunk);
        offset += chunk.length;
      }
      _recordedChunks.clear();

      final wavBytes = _wrapPcmAsWav(pcmBytes);
      final response = await http
          .post(
            Uri.parse('$_resolvedBackendUrl/api/transcribe'),
            headers: const <String, String>{
              'Content-Type': 'application/json',
            },
            body: jsonEncode(<String, String>{
              'audioBase64': base64Encode(wavBytes),
              'mimeType': 'audio/wav',
            }),
          )
          .timeout(const Duration(seconds: 30));

      final decoded = jsonDecode(response.body) as Map<String, dynamic>;
      if (response.statusCode < 200 || response.statusCode >= 300) {
        throw Exception(
          (decoded['error'] as String?) ?? 'Voice transcription failed.',
        );
      }

      final transcript = ((decoded['text'] as String?) ?? '').trim();
      if (!mounted) return;

      if (transcript.isEmpty) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('No spoken words were detected in that recording.'),
          ),
        );
        return;
      }

      _appendTranscriptToActiveNote(transcript);
    } catch (error) {
      if (!mounted) return;
      final friendly = _formatAiError(error);
      setState(() {
        _aiError = friendly;
      });
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(friendly),
          duration: const Duration(seconds: 4),
        ),
      );
    } finally {
      if (mounted) {
        setState(() {
          _isTranscribing = false;
        });
      }
    }
  }

  void _appendTranscriptToActiveNote(String transcript) {
    if (_activeNote == null) {
      _createNewNote();
    }
    setState(() {
      _selectedSection = 0;
    });
    final existing = _bodyController.text;
    final separator = existing.trim().isEmpty
        ? ''
        : (existing.endsWith('\n') || existing.endsWith(' ') ? '' : ' ');
    final updated = '$existing$separator$transcript';
    _bodyController.value = TextEditingValue(
      text: updated,
      selection: TextSelection.collapsed(offset: updated.length),
    );
  }

  Uint8List _wrapPcmAsWav(
    Uint8List pcmBytes, {
    int sampleRate = 16000,
    int channels = 1,
    int bitsPerSample = 16,
  }) {
    final dataSize = pcmBytes.length;
    final byteRate = sampleRate * channels * (bitsPerSample ~/ 8);
    final blockAlign = channels * (bitsPerSample ~/ 8);
    final wav = Uint8List(44 + dataSize);
    final header = ByteData.view(wav.buffer);

    // RIFF header
    wav.setRange(0, 4, const <int>[0x52, 0x49, 0x46, 0x46]); // RIFF
    header.setUint32(4, 36 + dataSize, Endian.little);
    wav.setRange(8, 12, const <int>[0x57, 0x41, 0x56, 0x45]); // WAVE
    // fmt subchunk
    wav.setRange(12, 16, const <int>[0x66, 0x6D, 0x74, 0x20]); // fmt
    header.setUint32(16, 16, Endian.little);
    header.setUint16(20, 1, Endian.little); // PCM
    header.setUint16(22, channels, Endian.little);
    header.setUint32(24, sampleRate, Endian.little);
    header.setUint32(28, byteRate, Endian.little);
    header.setUint16(32, blockAlign, Endian.little);
    header.setUint16(34, bitsPerSample, Endian.little);
    // data subchunk
    wav.setRange(36, 40, const <int>[0x64, 0x61, 0x74, 0x61]); // data
    header.setUint32(40, dataSize, Endian.little);
    wav.setRange(44, 44 + dataSize, pcmBytes);

    return wav;
  }

  @override
  Widget build(BuildContext context) {
    final borderColor =
        widget.darkMode ? const Color(0xFF1E293B) : const Color(0xFFE2E8F0);
    final surfaceColor =
        widget.darkMode ? const Color(0xFF020617) : Colors.white;
    final cardColor =
        widget.darkMode ? const Color(0xFF0F172A) : Colors.white;
    final toolbarColor =
        widget.darkMode ? const Color(0xFF0F172A) : const Color(0xFFF8FAFC);
    final mutedTextColor =
        widget.darkMode ? const Color(0xFF94A3B8) : const Color(0xFF64748B);
    final primaryTextColor =
        widget.darkMode ? const Color(0xFFF1F5F9) : const Color(0xFF0F172A);

    final activeDecoration = TextDecoration.combine(<TextDecoration>[
      if (_isUnderline) TextDecoration.underline,
      if (_isStrikethrough) TextDecoration.lineThrough,
    ]);

    return Scaffold(
      key: _scaffoldKey,

      // HEADER: Menu button only (no app name)
      appBar: AppBar(
        backgroundColor: surfaceColor,
        surfaceTintColor: Colors.transparent,
        elevation: 0,
        leadingWidth: _alerts.isNotEmpty ? 72 : 56,
        leading: InkWell(
          onTap: () => _scaffoldKey.currentState?.openDrawer(),
          borderRadius: BorderRadius.circular(8),
          child: Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Icon(Icons.menu, color: primaryTextColor),
              if (_alerts.isNotEmpty) ...[
                const SizedBox(width: 4),
                Text(
                  '${_alerts.length}',
                  style: TextStyle(
                    fontSize: 12,
                    fontWeight: FontWeight.w600,
                    color: widget.accentColor,
                  ),
                ),
              ],
            ],
          ),
        ),
        bottom: PreferredSize(
          preferredSize: const Size.fromHeight(1),
          child: Container(color: borderColor, height: 1),
        ),
      ),

      // MENU SIDEBAR
      drawer: Drawer(
        backgroundColor: cardColor,
        child: SafeArea(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Container(
                height: 52,
                padding: const EdgeInsets.symmetric(horizontal: 8),
                decoration: BoxDecoration(
                  border: Border(bottom: BorderSide(color: borderColor)),
                ),
                alignment: Alignment.centerRight,
                child: IconButton(
                  icon: const Icon(Icons.close),
                  tooltip: 'Close menu',
                  onPressed: () => Navigator.pop(context),
                ),
              ),
              Padding(
                padding: const EdgeInsets.all(12),
                child: Column(
                  children: [
                    _DrawerNavTile(
                      icon: Icons.description_outlined,
                      label: 'Notes',
                      selected: _selectedSection == 0,
                      accentColor: widget.accentColor,
                      onTap: () {
                        setState(() => _selectedSection = 0);
                        Navigator.pop(context);
                      },
                    ),
                    _DrawerNavTile(
                      icon: Icons.notifications_outlined,
                      label: 'Alerts',
                      badgeCount: _alerts.length,
                      selected: _selectedSection == 1,
                      accentColor: widget.accentColor,
                      onTap: () {
                        setState(() => _selectedSection = 1);
                        Navigator.pop(context);
                      },
                    ),
                    _DrawerNavTile(
                      icon: Icons.lightbulb_outline,
                      label: 'Assistant',
                      selected: _selectedSection == 2,
                      accentColor: widget.accentColor,
                      onTap: () {
                        setState(() => _selectedSection = 2);
                        Navigator.pop(context);
                      },
                    ),
                    _DrawerNavTile(
                      icon: Icons.settings_outlined,
                      label: 'Settings',
                      selected: _selectedSection == 3,
                      accentColor: widget.accentColor,
                      onTap: () {
                        setState(() => _selectedSection = 3);
                        Navigator.pop(context);
                      },
                    ),
                  ],
                ),
              ),
              Divider(color: borderColor, height: 1),
              Builder(
                builder: (context) {
                  final query = _searchQuery.trim().toLowerCase();
                  final filteredNotes = query.isEmpty
                      ? _notes
                      : _notes.where((note) {
                          return note.title.toLowerCase().contains(query) ||
                              note.content.toLowerCase().contains(query);
                        }).toList();

                  return Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        Padding(
                          padding: const EdgeInsets.fromLTRB(16, 12, 16, 8),
                          child: Row(
                            mainAxisAlignment: MainAxisAlignment.spaceBetween,
                            children: [
                              Text(
                                'Saved Notes',
                                style: TextStyle(
                                  fontSize: 12,
                                  fontWeight: FontWeight.w600,
                                  color: mutedTextColor,
                                ),
                              ),
                              Text(
                                query.isEmpty
                                    ? '${_notes.length}'
                                    : '${filteredNotes.length} / ${_notes.length}',
                                style: TextStyle(
                                  fontSize: 12,
                                  color: mutedTextColor,
                                ),
                              ),
                            ],
                          ),
                        ),
                        Padding(
                          padding: const EdgeInsets.fromLTRB(12, 0, 12, 8),
                          child: TextField(
                            controller: _searchController,
                            onChanged: (value) =>
                                setState(() => _searchQuery = value),
                            style: TextStyle(
                              fontSize: 13,
                              color: primaryTextColor,
                            ),
                            decoration: InputDecoration(
                              hintText: 'Search notes...',
                              hintStyle: TextStyle(
                                fontSize: 13,
                                color: mutedTextColor,
                              ),
                              isDense: true,
                              contentPadding: const EdgeInsets.symmetric(
                                horizontal: 10,
                                vertical: 10,
                              ),
                              prefixIcon: Icon(
                                Icons.search,
                                size: 18,
                                color: mutedTextColor,
                              ),
                              suffixIcon: _searchQuery.isNotEmpty
                                  ? IconButton(
                                      icon: Icon(
                                        Icons.close,
                                        size: 16,
                                        color: mutedTextColor,
                                      ),
                                      tooltip: 'Clear search',
                                      onPressed: () {
                                        _searchController.clear();
                                        setState(() => _searchQuery = '');
                                      },
                                    )
                                  : null,
                              filled: true,
                              fillColor: toolbarColor,
                              border: OutlineInputBorder(
                                borderRadius: BorderRadius.circular(10),
                                borderSide: BorderSide(color: borderColor),
                              ),
                              enabledBorder: OutlineInputBorder(
                                borderRadius: BorderRadius.circular(10),
                                borderSide: BorderSide(color: borderColor),
                              ),
                              focusedBorder: OutlineInputBorder(
                                borderRadius: BorderRadius.circular(10),
                                borderSide:
                                    BorderSide(color: widget.accentColor),
                              ),
                            ),
                          ),
                        ),
                        Expanded(
                          child: _notes.isEmpty
                              ? Padding(
                                  padding: const EdgeInsets.all(16),
                                  child: Text(
                                    'No saved notes.',
                                    style: TextStyle(
                                      fontSize: 12,
                                      color: mutedTextColor,
                                    ),
                                  ),
                                )
                              : filteredNotes.isEmpty
                                  ? Padding(
                                      padding: const EdgeInsets.all(16),
                                      child: Text(
                                        'No matching notes.',
                                        style: TextStyle(
                                          fontSize: 12,
                                          color: mutedTextColor,
                                        ),
                                      ),
                                    )
                                  : ListView.builder(
                                      padding: const EdgeInsets.symmetric(
                                        horizontal: 8,
                                      ),
                                      itemCount: filteredNotes.length,
                                      itemBuilder: (context, index) {
                                        final note = filteredNotes[index];
                                        final isSelected =
                                            _selectedSection == 0 &&
                                                note.id == _activeNoteId;
                                        return ListTile(
                                          dense: true,
                                          shape: RoundedRectangleBorder(
                                            borderRadius:
                                                BorderRadius.circular(8),
                                          ),
                                          tileColor: isSelected
                                              ? widget.accentColor.withAlpha(26)
                                              : null,
                                          title: Text(
                                            note.title.trim().isEmpty
                                                ? 'Untitled note'
                                                : note.title,
                                            maxLines: 1,
                                            overflow: TextOverflow.ellipsis,
                                            style: const TextStyle(
                                              fontWeight: FontWeight.w600,
                                            ),
                                          ),
                                          subtitle: Text(
                                            note.content.trim().isEmpty
                                                ? note.updatedAt
                                                : note.content,
                                            maxLines: 1,
                                            overflow: TextOverflow.ellipsis,
                                          ),
                                          trailing: IconButton(
                                            icon: const Icon(
                                              Icons.delete_outline,
                                              size: 18,
                                            ),
                                            tooltip: 'Delete note',
                                            onPressed: () =>
                                                _deleteNote(note.id),
                                          ),
                                          onTap: () {
                                            _selectNote(note.id);
                                            Navigator.pop(context);
                                          },
                                        );
                                      },
                                    ),
                        ),
                      ],
                    ),
                  );
                },
              ),
            ],
          ),
        ),
      ),

      // BODY
      body: SafeArea(
        child: _buildBody(
          borderColor: borderColor,
          cardColor: cardColor,
          toolbarColor: toolbarColor,
          mutedTextColor: mutedTextColor,
          primaryTextColor: primaryTextColor,
          activeDecoration: activeDecoration,
        ),
      ),

      // FOOTER: Left voice status, Center red circle voice-to-text, Right New Note
      bottomNavigationBar: Container(
        height: 64,
        padding: const EdgeInsets.symmetric(horizontal: 16),
        decoration: BoxDecoration(
          color: surfaceColor,
          border: Border(top: BorderSide(color: borderColor)),
        ),
        child: Stack(
          alignment: Alignment.center,
          children: [
            if (_isRecording || _isTranscribing)
              Align(
                alignment: Alignment.centerLeft,
                child: Text(
                  _isRecording ? 'Recording...' : 'Transcribing...',
                  style: TextStyle(
                    fontSize: 12,
                    fontWeight: FontWeight.w600,
                    color: _isRecording
                        ? const Color(0xFFDC2626)
                        : mutedTextColor,
                  ),
                ),
              ),
            Align(
              alignment: Alignment.center,
              child: InkWell(
                onTap: _isTranscribing ? null : _toggleVoiceRecording,
                customBorder: const CircleBorder(),
                child: Container(
                  width: 44,
                  height: 44,
                  decoration: BoxDecoration(
                    color: _isTranscribing
                        ? const Color(0xFFEF4444)
                        : const Color(0xFFDC2626),
                    shape: BoxShape.circle,
                    boxShadow: _isRecording
                        ? [
                            BoxShadow(
                              color: const Color(0xFFDC2626).withAlpha(77),
                              blurRadius: 0,
                              spreadRadius: 4,
                            ),
                          ]
                        : null,
                  ),
                  child: _isTranscribing
                      ? const Center(
                          child: SizedBox(
                            width: 18,
                            height: 18,
                            child: CircularProgressIndicator(
                              strokeWidth: 2,
                              color: Colors.white,
                            ),
                          ),
                        )
                      : Icon(
                          _isRecording ? Icons.stop : Icons.mic,
                          color: Colors.white,
                          size: 20,
                        ),
                ),
              ),
            ),
            Align(
              alignment: Alignment.centerRight,
              child: FilledButton.icon(
                onPressed: _createNewNote,
                icon: const Icon(Icons.add, size: 18),
                label: const Text('New Note'),
                style: FilledButton.styleFrom(
                  backgroundColor: widget.accentColor,
                  foregroundColor: Colors.white,
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(8),
                  ),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildBody({
    required Color borderColor,
    required Color cardColor,
    required Color toolbarColor,
    required Color mutedTextColor,
    required Color primaryTextColor,
    required TextDecoration activeDecoration,
  }) {
    if (_selectedSection == 0) {
      if (_activeNote == null) {
        return Center(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(
                'No note selected.',
                style: TextStyle(color: mutedTextColor),
              ),
              const SizedBox(height: 12),
              FilledButton(
                onPressed: _createNewNote,
                style: FilledButton.styleFrom(
                  backgroundColor: widget.accentColor,
                ),
                child: const Text('Create new note'),
              ),
            ],
          ),
        );
      }

      return Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Expanded(
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 12),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  TextField(
                    controller: _titleController,
                    decoration: const InputDecoration(
                      hintText: 'Title',
                      border: InputBorder.none,
                    ),
                    style: TextStyle(
                      fontSize: 24,
                      fontWeight: FontWeight.w700,
                      color: primaryTextColor,
                    ),
                  ),
                  Divider(color: borderColor, height: 1),
                  const SizedBox(height: 12),
                  Expanded(
                    child: TextField(
                      controller: _bodyController,
                      maxLines: null,
                      expands: true,
                      textAlign: _textAlign,
                      textAlignVertical: TextAlignVertical.top,
                      decoration: const InputDecoration(
                        hintText: 'Start writing...',
                        border: InputBorder.none,
                      ),
                      style: TextStyle(
                        fontSize: _fontSize,
                        height: 1.5,
                        color: primaryTextColor,
                        fontWeight:
                            _isBold ? FontWeight.w700 : FontWeight.w400,
                        fontStyle:
                            _isItalic ? FontStyle.italic : FontStyle.normal,
                        decoration: activeDecoration,
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),

          // Bottom of Body: Text writing features toolbar
          Container(
            height: 48,
            decoration: BoxDecoration(
              color: toolbarColor,
              border: Border(top: BorderSide(color: borderColor)),
            ),
            child: SingleChildScrollView(
              scrollDirection: Axis.horizontal,
              padding: const EdgeInsets.symmetric(horizontal: 12),
              child: Row(
                children: [
                  DropdownButton<double>(
                    value: _fontSize,
                    underline: const SizedBox.shrink(),
                    items: const [
                      DropdownMenuItem(value: 14, child: Text('Small')),
                      DropdownMenuItem(value: 16, child: Text('Normal')),
                      DropdownMenuItem(value: 20, child: Text('Large')),
                      DropdownMenuItem(value: 26, child: Text('Heading')),
                    ],
                    onChanged: (val) {
                      if (val != null) setState(() => _fontSize = val);
                    },
                  ),
                  const SizedBox(width: 4),
                  IconButton(
                    icon: const Icon(Icons.format_bold),
                    tooltip: 'Bold',
                    color: _isBold ? widget.accentColor : null,
                    onPressed: () => setState(() => _isBold = !_isBold),
                  ),
                  IconButton(
                    icon: const Icon(Icons.format_italic),
                    tooltip: 'Italic',
                    color: _isItalic ? widget.accentColor : null,
                    onPressed: () => setState(() => _isItalic = !_isItalic),
                  ),
                  IconButton(
                    icon: const Icon(Icons.format_underlined),
                    tooltip: 'Underline',
                    color: _isUnderline ? widget.accentColor : null,
                    onPressed: () =>
                        setState(() => _isUnderline = !_isUnderline),
                  ),
                  IconButton(
                    icon: const Icon(Icons.format_strikethrough),
                    tooltip: 'Strikethrough',
                    color: _isStrikethrough ? widget.accentColor : null,
                    onPressed: () =>
                        setState(() => _isStrikethrough = !_isStrikethrough),
                  ),
                  VerticalDivider(
                    color: borderColor,
                    indent: 12,
                    endIndent: 12,
                  ),
                  IconButton(
                    icon: const Icon(Icons.format_list_bulleted),
                    tooltip: 'Bulleted list',
                    onPressed: () => _insertLinePrefix('• '),
                  ),
                  IconButton(
                    icon: const Icon(Icons.format_list_numbered),
                    tooltip: 'Numbered list',
                    onPressed: () => _insertLinePrefix('', numbered: true),
                  ),
                  IconButton(
                    icon: const Icon(Icons.format_quote),
                    tooltip: 'Quote',
                    onPressed: () => _insertLinePrefix('> '),
                  ),
                  VerticalDivider(
                    color: borderColor,
                    indent: 12,
                    endIndent: 12,
                  ),
                  IconButton(
                    icon: const Icon(Icons.format_align_left),
                    tooltip: 'Align left',
                    color:
                        _textAlign == TextAlign.left ? widget.accentColor : null,
                    onPressed: () =>
                        setState(() => _textAlign = TextAlign.left),
                  ),
                  IconButton(
                    icon: const Icon(Icons.format_align_center),
                    tooltip: 'Align center',
                    color: _textAlign == TextAlign.center
                        ? widget.accentColor
                        : null,
                    onPressed: () =>
                        setState(() => _textAlign = TextAlign.center),
                  ),
                  IconButton(
                    icon: const Icon(Icons.format_align_right),
                    tooltip: 'Align right',
                    color: _textAlign == TextAlign.right
                        ? widget.accentColor
                        : null,
                    onPressed: () =>
                        setState(() => _textAlign = TextAlign.right),
                  ),
                  VerticalDivider(
                    color: borderColor,
                    indent: 12,
                    endIndent: 12,
                  ),
                  IconButton(
                    icon: const Icon(Icons.undo),
                    tooltip: 'Undo',
                    onPressed: _undoStack.isNotEmpty ? _undo : null,
                  ),
                  IconButton(
                    icon: const Icon(Icons.redo),
                    tooltip: 'Redo',
                    onPressed: _redoStack.isNotEmpty ? _redo : null,
                  ),
                  IconButton(
                    icon: const Icon(Icons.format_clear),
                    tooltip: 'Clear formatting',
                    onPressed: _clearFormatting,
                  ),
                ],
              ),
            ),
          ),
        ],
      );
    }

    if (_selectedSection == 1) {
      return ListView(
        padding: const EdgeInsets.all(20),
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'AI Assistant Alerts',
                      style: TextStyle(
                        fontSize: 20,
                        fontWeight: FontWeight.w700,
                        color: primaryTextColor,
                      ),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      'Timely reminders surfaced from your notes · ${_alerts.length} active',
                      style: TextStyle(fontSize: 13, color: mutedTextColor),
                    ),
                  ],
                ),
              ),
              FilledButton.icon(
                onPressed: _isAnalyzingNotes
                    ? null
                    : () => _analyzeNotes(notifyOnNew: true),
                icon: _isAnalyzingNotes
                    ? const SizedBox(
                        width: 14,
                        height: 14,
                        child: CircularProgressIndicator(strokeWidth: 2),
                      )
                    : const Icon(Icons.refresh, size: 16),
                label: Text(_isAnalyzingNotes ? 'Scanning...' : 'Analyze'),
                style: FilledButton.styleFrom(
                  backgroundColor: widget.accentColor,
                ),
              ),
            ],
          ),
          if (_aiError != null) ...[
            const SizedBox(height: 12),
            Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: const Color(0xFFFEF2F2),
                borderRadius: BorderRadius.circular(10),
                border: Border.all(color: const Color(0xFFFECACA)),
              ),
              child: Text(
                _aiError!,
                style: const TextStyle(fontSize: 12, color: Color(0xFFB91C1C)),
              ),
            ),
          ],
          const SizedBox(height: 12),
          Divider(color: borderColor, height: 1),
          const SizedBox(height: 16),
          if (_alerts.isEmpty)
            Container(
              padding: const EdgeInsets.all(28),
              decoration: BoxDecoration(
                color: cardColor,
                borderRadius: BorderRadius.circular(16),
                border: Border.all(color: borderColor),
              ),
              child: Column(
                children: [
                  Icon(Icons.notifications_none,
                      size: 32, color: mutedTextColor),
                  const SizedBox(height: 10),
                  Text(
                    'No active notifications',
                    style: TextStyle(
                      fontSize: 16,
                      fontWeight: FontWeight.w600,
                      color: primaryTextColor,
                    ),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    'You have cleared every reminder.',
                    style: TextStyle(fontSize: 13, color: mutedTextColor),
                  ),
                  const SizedBox(height: 16),
                  FilledButton(
                    onPressed: () => setState(() => _selectedSection = 0),
                    style: FilledButton.styleFrom(
                      backgroundColor: widget.accentColor,
                    ),
                    child: const Text('Back to Notes'),
                  ),
                ],
              ),
            )
          else
            ..._alerts.map(
              (alert) => Container(
                margin: const EdgeInsets.only(bottom: 12),
                padding: const EdgeInsets.all(16),
                decoration: BoxDecoration(
                  color: cardColor,
                  borderRadius: BorderRadius.circular(16),
                  border: Border.all(color: borderColor),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Text(
                          '${alert.category} · ${alert.dueLabel}',
                          style: TextStyle(fontSize: 12, color: mutedTextColor),
                        ),
                        IconButton(
                          icon: const Icon(Icons.close, size: 18),
                          tooltip: 'Dismiss',
                          onPressed: () {
                            setState(
                              () =>
                                  _alerts.removeWhere((a) => a.id == alert.id),
                            );
                            _persistNotesAndAlerts();
                          },
                        ),
                      ],
                    ),
                    Text(
                      alert.title,
                      style: TextStyle(
                        fontSize: 16,
                        fontWeight: FontWeight.w600,
                        color: primaryTextColor,
                      ),
                    ),
                    const SizedBox(height: 6),
                    Text(
                      alert.summary,
                      style: TextStyle(
                        fontSize: 14,
                        height: 1.4,
                        color: mutedTextColor,
                      ),
                    ),
                    const SizedBox(height: 12),
                    Divider(color: borderColor, height: 1),
                    const SizedBox(height: 12),
                    Row(
                      children: [
                        FilledButton(
                          onPressed: () => _selectNote(alert.noteId),
                          style: FilledButton.styleFrom(
                            backgroundColor: widget.accentColor,
                          ),
                          child: const Text('Open Note'),
                        ),
                        const SizedBox(width: 8),
                        TextButton(
                          onPressed: () {
                            setState(
                              () =>
                                  _alerts.removeWhere((a) => a.id == alert.id),
                            );
                            _persistNotesAndAlerts();
                          },
                          child: const Text('Dismiss'),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
            ),
        ],
      );
    }

    if (_selectedSection == 2) {
      return ListView(
        padding: const EdgeInsets.all(20),
        children: [
          Text(
            'Notification Assistant',
            style: TextStyle(
              fontSize: 20,
              fontWeight: FontWeight.w700,
              color: primaryTextColor,
            ),
          ),
          const SizedBox(height: 2),
          Text(
            'Configure how the assistant monitors your notes and notifies you.',
            style: TextStyle(fontSize: 13, color: mutedTextColor),
          ),
          const SizedBox(height: 12),
          Divider(color: borderColor, height: 1),
          const SizedBox(height: 16),
          Container(
            decoration: BoxDecoration(
              color: cardColor,
              borderRadius: BorderRadius.circular(16),
              border: Border.all(color: borderColor),
            ),
            child: Column(
              children: [
                SwitchListTile(
                  title: const Text('Proactive Reminders'),
                  secondary: Icon(Icons.lightbulb_outline,
                      color: widget.accentColor),
                  subtitle: const Text(
                    'Notify when a note mentions an upcoming time or task.',
                  ),
                  value: _proactiveReminders,
                  onChanged: (val) {
                    setState(() => _proactiveReminders = val);
                    _persistPreferences();
                    _scheduleAiAnalysis();
                  },
                ),
                Divider(color: borderColor, height: 1),
                SwitchListTile(
                  title: const Text('Morning Summary'),
                  subtitle: const Text(
                    'Deliver a single daily briefing of open items from notes.',
                  ),
                  value: _morningDigest,
                  onChanged: (val) {
                    setState(() => _morningDigest = val);
                    _persistPreferences();
                    _scheduleAiAnalysis();
                  },
                ),
                Divider(color: borderColor, height: 1),
                SwitchListTile(
                  title: const Text('Deadline Detection'),
                  subtitle: const Text(
                    'Watch for due dates inside newly edited notepad entries.',
                  ),
                  value: _deadlineDetection,
                  onChanged: (val) {
                    setState(() => _deadlineDetection = val);
                    _persistPreferences();
                    _scheduleAiAnalysis();
                  },
                ),
              ],
            ),
          ),
          const SizedBox(height: 16),
          Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              color: cardColor,
              borderRadius: BorderRadius.circular(16),
              border: Border.all(color: borderColor),
            ),
            child: Row(
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        'Scan Notes Now',
                        style: TextStyle(
                          fontSize: 14,
                          fontWeight: FontWeight.w600,
                          color: primaryTextColor,
                        ),
                      ),
                      const SizedBox(height: 2),
                      Text(
                        'Check all saved notes for reminders, deadlines, and summaries.',
                        style: TextStyle(fontSize: 12, color: mutedTextColor),
                      ),
                    ],
                  ),
                ),
                const SizedBox(width: 12),
                FilledButton.icon(
                  onPressed: _isAnalyzingNotes
                      ? null
                      : () => _analyzeNotes(notifyOnNew: true),
                  icon: _isAnalyzingNotes
                      ? const SizedBox(
                          width: 14,
                          height: 14,
                          child: CircularProgressIndicator(strokeWidth: 2),
                        )
                      : const Icon(Icons.refresh, size: 16),
                  label: Text(_isAnalyzingNotes ? 'Scanning...' : 'Scan Notes'),
                  style: FilledButton.styleFrom(
                    backgroundColor: widget.accentColor,
                  ),
                ),
              ],
            ),
          ),
          if (_aiError != null) ...[
            const SizedBox(height: 12),
            Text(
              _aiError!,
              style: const TextStyle(fontSize: 12, color: Color(0xFFB91C1C)),
            ),
          ],
        ],
      );
    }

    // Settings
    return ListView(
      padding: const EdgeInsets.all(20),
      children: [
        Text(
          'Settings',
          style: TextStyle(
            fontSize: 20,
            fontWeight: FontWeight.w700,
            color: primaryTextColor,
          ),
        ),
        const SizedBox(height: 2),
        Text(
          'Customize appearance, UI color, and notification cadence.',
          style: TextStyle(fontSize: 13, color: mutedTextColor),
        ),
        const SizedBox(height: 12),
        Divider(color: borderColor, height: 1),
        const SizedBox(height: 16),
        Container(
          decoration: BoxDecoration(
            color: cardColor,
            borderRadius: BorderRadius.circular(16),
            border: Border.all(color: borderColor),
          ),
          child: SwitchListTile(
            secondary: Icon(
              widget.darkMode ? Icons.dark_mode : Icons.light_mode,
              color: widget.accentColor,
            ),
            title: const Text('Dark Mode'),
            subtitle: const Text(
              'Switch between bright paper and low-glare dark surfaces.',
            ),
            value: widget.darkMode,
            onChanged: widget.onToggleDarkMode,
          ),
        ),
        const SizedBox(height: 16),
        Container(
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(
            color: cardColor,
            borderRadius: BorderRadius.circular(16),
            border: Border.all(color: borderColor),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                'UI Color',
                style: TextStyle(
                  fontSize: 15,
                  fontWeight: FontWeight.w600,
                  color: primaryTextColor,
                ),
              ),
              const SizedBox(height: 4),
              Text(
                'Choose the accent color used for primary buttons and active controls.',
                style: TextStyle(fontSize: 12, color: mutedTextColor),
              ),
              const SizedBox(height: 14),
              Wrap(
                spacing: 10,
                runSpacing: 10,
                children: _uiColors.map((preset) {
                  final selected = widget.accentColor == preset.color;
                  return ChoiceChip(
                    label: Text(preset.label),
                    selected: selected,
                    avatar: CircleAvatar(backgroundColor: preset.color),
                    onSelected: (_) =>
                        widget.onSelectAccentColor(preset.color),
                  );
                }).toList(),
              ),
            ],
          ),
        ),
        const SizedBox(height: 16),
        Container(
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(
            color: cardColor,
            borderRadius: BorderRadius.circular(16),
            border: Border.all(color: borderColor),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                'Notification Frequency',
                style: TextStyle(
                  fontSize: 15,
                  fontWeight: FontWeight.w600,
                  color: primaryTextColor,
                ),
              ),
              const SizedBox(height: 4),
              Text(
                'Controls when the assistant notifies you about note updates.',
                style: TextStyle(fontSize: 12, color: mutedTextColor),
              ),
              const SizedBox(height: 14),
              SegmentedButton<AlertCadence>(
                segments: const <ButtonSegment<AlertCadence>>[
                  ButtonSegment(
                    value: AlertCadence.immediate,
                    label: Text('Immediate'),
                  ),
                  ButtonSegment(
                    value: AlertCadence.hourly,
                    label: Text('Hourly'),
                  ),
                  ButtonSegment(
                    value: AlertCadence.daily,
                    label: Text('Daily'),
                  ),
                ],
                selected: <AlertCadence>{_cadence},
                onSelectionChanged: (selection) {
                  setState(() => _cadence = selection.first);
                  _persistPreferences();
                },
              ),
            ],
          ),
        ),
        const SizedBox(height: 16),
        Container(
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(
            color: cardColor,
            borderRadius: BorderRadius.circular(16),
            border: Border.all(color: borderColor),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                'AI Backend Server',
                style: TextStyle(
                  fontSize: 15,
                  fontWeight: FontWeight.w600,
                  color: primaryTextColor,
                ),
              ),
              const SizedBox(height: 4),
              Text(
                'Used for voice transcription and AI note alerts. Set API_BASE_URL at build time or point to your running server.',
                style: TextStyle(fontSize: 12, color: mutedTextColor),
              ),
              const SizedBox(height: 12),
              TextField(
                controller: _serverUrlController,
                onChanged: (_) => _persistPreferences(),
                style: TextStyle(fontSize: 13, color: primaryTextColor),
                decoration: InputDecoration(
                  hintText: _defaultBackendBaseUrl,
                  isDense: true,
                  contentPadding: const EdgeInsets.symmetric(
                    horizontal: 12,
                    vertical: 10,
                  ),
                  border: OutlineInputBorder(
                    borderRadius: BorderRadius.circular(10),
                  ),
                ),
              ),
              const SizedBox(height: 10),
              Row(
                children: [
                  FilledButton(
                    onPressed:
                        _isTestingServer ? null : _testServerConnection,
                    style: FilledButton.styleFrom(
                      backgroundColor: widget.accentColor,
                    ),
                    child: Text(
                      _isTestingServer ? 'Checking...' : 'Test Connection',
                    ),
                  ),
                  const SizedBox(width: 8),
                  TextButton(
                    onPressed: () {
                      setState(() {
                        _serverUrlController.text = _defaultBackendBaseUrl;
                        _serverStatus = null;
                      });
                      _persistPreferences();
                    },
                    child: const Text('Reset Default'),
                  ),
                ],
              ),
              if (_serverStatus != null) ...[
                const SizedBox(height: 10),
                Text(
                  _serverStatus!,
                  style: TextStyle(fontSize: 12, color: mutedTextColor),
                ),
              ],
            ],
          ),
        ),
      ],
    );
  }
}

class _DrawerNavTile extends StatelessWidget {
  const _DrawerNavTile({
    required this.icon,
    required this.label,
    required this.selected,
    required this.accentColor,
    required this.onTap,
    this.badgeCount = 0,
  });

  final IconData icon;
  final String label;
  final bool selected;
  final Color accentColor;
  final VoidCallback onTap;
  final int badgeCount;

  @override
  Widget build(BuildContext context) {
    return ListTile(
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
      tileColor: selected ? accentColor.withAlpha(31) : null,
      leading: Icon(icon, color: selected ? accentColor : null),
      title: Text(
        label,
        style: TextStyle(
          fontWeight: selected ? FontWeight.w600 : FontWeight.w500,
          color: selected ? accentColor : null,
        ),
      ),
      trailing: badgeCount > 0
          ? Text(
              '$badgeCount',
              style: TextStyle(
                fontSize: 12,
                fontWeight: FontWeight.w600,
                color: accentColor,
              ),
            )
          : null,
      onTap: onTap,
    );
  }
}
